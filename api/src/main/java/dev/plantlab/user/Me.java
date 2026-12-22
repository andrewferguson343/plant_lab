package dev.plantlab.user;

import java.util.UUID;

/**
 * The signed-in user, as a controller parameter: {@code Me me}. Requests to /api/** only reach controllers signed
 * in, so it is always there (see {@link MeResolver}).
 */
public record Me(UUID id, String name) {
}
