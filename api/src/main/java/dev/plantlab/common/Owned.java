package dev.plantlab.common;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;

/** Every lab table has an owner_id: helpers for keeping labs apart. */
public final class Owned {

	private Owned() {
	}

	/**
	 * 404 if this id is already another lab's row. Ids are chosen by the client, so without this a PUT could
	 * overwrite someone else's row; the upserts' {@code WHERE owner_id = EXCLUDED.owner_id} backs it up.
	 * {@code table} is always a constant from our own code.
	 */
	public static void requireOwnOrNew(JdbcClient jdbc, UUID owner, String table, UUID id, String what) {
		boolean theirs = jdbc.sql("SELECT EXISTS (SELECT 1 FROM " + table + " WHERE id = :id AND owner_id <> :owner)")
			.param("id", id)
			.param("owner", owner)
			.query(Boolean.class)
			.single();
		if (theirs) {
			throw ApiException.notFound(what);
		}
	}

}
