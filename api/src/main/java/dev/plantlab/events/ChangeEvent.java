package dev.plantlab.events;

import java.util.UUID;

/**
 * Something changed in one lab. Sent after the transaction commits to that lab's open pages, over server-sent
 * events, as {@link #forPage()}.
 *
 * @param owner        whose lab changed; never sent to pages
 * @param entity       experiment, group, plant, observation, seedlot, stock or task
 * @param op           upsert or delete
 * @param experimentId the experiment the change belongs to (for an experiment, its own id)
 * @param source       the X-Client id of the page that made the change, so it can ignore its own echo
 */
public record ChangeEvent(UUID owner, String entity, UUID id, UUID experimentId, String op, String source) {

	/** What a page gets. */
	public record Page(String entity, UUID id, UUID experimentId, String op, String source) {
	}

	public Page forPage() {
		return new Page(entity, id, experimentId, op, source);
	}

	public static ChangeEvent upsert(UUID owner, String entity, UUID id, UUID experimentId, String source) {
		return new ChangeEvent(owner, entity, id, experimentId, "upsert", source);
	}

	public static ChangeEvent delete(UUID owner, String entity, UUID id, UUID experimentId, String source) {
		return new ChangeEvent(owner, entity, id, experimentId, "delete", source);
	}

}
