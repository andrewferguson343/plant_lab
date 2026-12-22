package dev.plantlab.config;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import dev.plantlab.common.ApiException;
import dev.plantlab.user.LabPrincipals;
import dev.plantlab.user.Me;

/**
 * Per-user limits on changes and photo uploads, so one account (signing up is open) can't flood the server.
 * Token buckets in memory: right for the single instance this runs as; behind several instances each would
 * allow the full rate.
 */
@Component
public class RateLimiter implements HandlerInterceptor {

	/** A bucket of {@code capacity} tokens, refilled at {@code perSecond}. */
	static final class Bucket {
		private final double capacity;
		private final double perSecond;
		private double tokens;
		private long last;

		Bucket(double capacity, double perSecond, long now) {
			this.capacity = capacity;
			this.perSecond = perSecond;
			this.tokens = capacity;
			this.last = now;
		}

		/** Takes a token, or says how many seconds until one is free. */
		synchronized long take(long now) {
			tokens = Math.min(capacity, tokens + (now - last) / 1e9 * perSecond);
			last = now;
			if (tokens >= 1) {
				tokens -= 1;
				return 0;
			}
			return (long) Math.ceil((1 - tokens) / perSecond);
		}

		synchronized boolean full(long now) {
			return tokens + (now - last) / 1e9 * perSecond >= capacity;
		}
	}

	private final PlantLabProperties.Limits limits;
	private final Map<UUID, Bucket> writes = new ConcurrentHashMap<>();
	private final Map<UUID, Bucket> photos = new ConcurrentHashMap<>();

	/** Reports of public labs, by user or (signed out) by address: a few an hour is plenty for a real report. */
	private final Map<String, Bucket> reports = new ConcurrentHashMap<>();

	public RateLimiter(PlantLabProperties properties) {
		this.limits = properties.limits();
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		String method = request.getMethod();
		if (method.equals("GET") || method.equals("HEAD") || method.equals("OPTIONS")) {
			return true;
		}
		Me me = LabPrincipals.me(SecurityContextHolder.getContext().getAuthentication());
		if (me == null) {
			return true; // signing in and out; everything else in /api needs a user anyway
		}
		long now = System.nanoTime();
		check(response, writes.computeIfAbsent(me.id(),
				k -> new Bucket(limits.writesPerMinute(), limits.writesPerMinute() / 60.0, now)), now,
				"That's a lot of changes at once. Wait a moment and try again.");
		if (method.equals("POST") && request.getRequestURI().equals("/api/photos")) {
			check(response, photos.computeIfAbsent(me.id(),
					k -> new Bucket(Math.max(1, limits.photosPerHour() / 5), limits.photosPerHour() / 3600.0, now)), now,
					"That's a lot of photos for one hour. Try again later.");
		}
		return true;
	}

	/** For {@code POST /api/u/{handle}/report}, which anyone may send. */
	public void checkReport(String who, HttpServletResponse response) {
		long now = System.nanoTime();
		check(response, reports.computeIfAbsent(who, k -> new Bucket(5, 5 / 3600.0, now)), now,
				"That's a lot of reports. Try again later, or write to the address on the privacy page.");
	}

	private static void check(HttpServletResponse response, Bucket bucket, long now, String message) {
		long wait = bucket.take(now);
		if (wait > 0) {
			response.setHeader("Retry-After", Long.toString(wait));
			throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, message);
		}
	}

	/** Forgets users whose buckets have refilled: they are the same as new. */
	@Scheduled(fixedDelay = 10, timeUnit = java.util.concurrent.TimeUnit.MINUTES)
	void prune() {
		long now = System.nanoTime();
		writes.values().removeIf(b -> b.full(now));
		photos.values().removeIf(b -> b.full(now));
		reports.values().removeIf(b -> b.full(now));
	}

}
