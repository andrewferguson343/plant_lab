package dev.plantlab.events;

import java.util.UUID;

/**
 * Something changed. Sent to every open page over server-sent events after the transaction commits.
 *
 * @param entity       experiment, group, plant or observation
 * @param op           upsert or delete
 * @param experimentId the experiment the change belongs to (for an experiment, its own id)
 * @param source       the X-Client id of the page that made the change, so it can ignore its own echo
 */
public record ChangeEvent(String entity, UUID id, UUID experimentId, String op, String source) {

	public static ChangeEvent upsert(String entity, UUID id, UUID experimentId, String source) {
		return new ChangeEvent(entity, id, experimentId, "upsert", source);
	}

	public static ChangeEvent delete(String entity, UUID id, UUID experimentId, String source) {
		return new ChangeEvent(entity, id, experimentId, "delete", source);
	}

}
