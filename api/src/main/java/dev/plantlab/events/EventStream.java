package dev.plantlab.events;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import dev.plantlab.user.Me;

/** Live sync: {@code GET /api/events} streams {@link ChangeEvent}s to every page open on that lab. */
@RestController
public class EventStream {

	private static final long TIMEOUT_MS = Duration.ofMinutes(30).toMillis();

	/** Open pages, by the lab they show. */
	private final Map<UUID, Set<SseEmitter>> emitters = new ConcurrentHashMap<>();

	@GetMapping(path = "/api/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	SseEmitter subscribe(Me me, HttpServletResponse response) throws IOException {
		response.setHeader("X-Accel-Buffering", "no");
		response.setHeader("Cache-Control", "no-cache");
		SseEmitter emitter = new SseEmitter(TIMEOUT_MS);
		Set<SseEmitter> mine = emitters.computeIfAbsent(me.id(), k -> ConcurrentHashMap.newKeySet());
		mine.add(emitter);
		emitter.onCompletion(() -> mine.remove(emitter));
		emitter.onTimeout(emitter::complete);
		emitter.onError(ex -> mine.remove(emitter));
		emitter.send(SseEmitter.event().reconnectTime(3000).comment("connected"));
		return emitter;
	}

	/** Runs after commit, so pages never hear about a write that rolled back. */
	@TransactionalEventListener(fallbackExecution = true)
	void publish(ChangeEvent event) {
		Set<SseEmitter> pages = emitters.getOrDefault(event.owner(), Set.of());
		for (SseEmitter emitter : pages) {
			try {
				emitter.send(SseEmitter.event().data(event.forPage(), MediaType.APPLICATION_JSON));
			}
			catch (IOException | IllegalStateException ex) {
				pages.remove(emitter);
			}
		}
	}

	/** Ends this user's live pages (suspended or deleted). They reconnect, and are then turned away as signed out. */
	public void disconnect(UUID owner) {
		Set<SseEmitter> pages = emitters.remove(owner);
		if (pages != null) {
			pages.forEach(SseEmitter::complete);
		}
	}

	/** Keeps proxies and phones from closing idle streams. */
	@Scheduled(fixedRate = 25_000)
	void heartbeat() {
		for (Set<SseEmitter> pages : emitters.values()) {
			for (SseEmitter emitter : pages) {
				try {
					emitter.send(SseEmitter.event().comment("ping"));
				}
				catch (IOException | IllegalStateException ex) {
					pages.remove(emitter);
				}
			}
		}
	}

}
