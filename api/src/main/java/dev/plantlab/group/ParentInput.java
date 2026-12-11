package dev.plantlab.group;

import java.util.UUID;

import jakarta.validation.constraints.Size;

/** A parent in a group PUT: a tracked plant, a name, or both. */
public record ParentInput(UUID plantId, @Size(max = 200) String name) {
}
