package dev.plantlab.group;

import java.util.UUID;

/**
 * One parent of a cross, as the API returns it.
 *
 * @param plantId      the linked tracked plant, or null for a parent known only by name
 * @param name         the stored label
 * @param plantTag     the linked plant's current tag (follows renames)
 * @param experimentId the experiment the linked plant belongs to, for navigation
 */
public record Parent(UUID plantId, String name, String plantTag, UUID experimentId) {
}
