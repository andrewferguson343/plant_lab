package dev.plantlab.group;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import dev.plantlab.common.ApiException;
import dev.plantlab.config.RequestGuardFilter;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import dev.plantlab.user.Me;

@RestController
@RequestMapping("/api")
class GroupController {

	private final GroupService groups;

	GroupController(GroupService groups) {
		this.groups = groups;
	}

	@GetMapping("/experiments/{experimentId}/groups")
	List<TreatmentGroup> list(Me me, @PathVariable UUID experimentId) {
		return groups.listByExperiment(me.id(), experimentId);
	}

	@GetMapping("/groups/{id}")
	TreatmentGroup get(Me me, @PathVariable UUID id) {
		return groups.find(me.id(), id).orElseThrow(() -> ApiException.notFound("Group"));
	}

	@PutMapping("/groups/{id}")
	TreatmentGroup put(Me me, @PathVariable UUID id, @Valid @RequestBody GroupInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return groups.upsert(me.id(), id, body, source);
	}

	@DeleteMapping("/groups/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(Me me, @PathVariable UUID id, @RequestParam(defaultValue = "false") boolean keepPlants,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		groups.delete(me.id(), id, keepPlants, source);
	}

}
