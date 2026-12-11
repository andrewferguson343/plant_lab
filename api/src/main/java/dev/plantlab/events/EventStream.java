package dev.plantlab.events;

import java.io.IOException;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Live sync: {@code GET /api/events} streams {@link ChangeEvent}s to every open page. */
@RestController
public class EventStream {

	private static final long TIMEOUT_MS = Duration.ofMinutes(30).toMillis();

	private final Set<SseEmitter> emitters = ConcurrentHashMap.newKeySet();

	@GetMapping(path = "/api/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	SseEmitter subscribe(HttpServletResponse response) throws IOException {
		response.setHeader("X-Accel-Buffering", "no");
		response.setHeader("Cache-Control", "no-cache");
		SseEmitter emitter = new SseEmitter(TIMEOUT_MS);
		emitters.add(emitter);
		emitter.onCompletion(() -> emitters.remove(emitter));
		emitter.onTimeout(emitter::complete);
		emitter.onError(ex -> emitters.remove(emitter));
		emitter.send(SseEmitter.event().reconnectTime(3000).comment("connected"));
		return emitter;
	}

	/** Runs after commit, so pages never hear about a write that rolled back. */
	@TransactionalEventListener(fallbackExecution = true)
	void publish(ChangeEvent event) {
		for (SseEmitter emitter : emitters) {
			try {
				emitter.send(SseEmitter.event().data(event, MediaType.APPLICATION_JSON));
			}
			catch (IOException | IllegalStateException ex) {
				emitters.remove(emitter);
			}
		}
	}

	/** Keeps proxies and phones from closing idle streams. */
	@Scheduled(fixedRate = 25_000)
	void heartbeat() {
		for (SseEmitter emitter : emitters) {
			try {
				emitter.send(SseEmitter.event().comment("ping"));
			}
			catch (IOException | IllegalStateException ex) {
				emitters.remove(emitter);
			}
		}
	}

}
