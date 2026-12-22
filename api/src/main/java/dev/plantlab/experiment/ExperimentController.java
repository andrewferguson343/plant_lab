package dev.plantlab.experiment;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import dev.plantlab.common.ApiException;
import dev.plantlab.config.RequestGuardFilter;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import dev.plantlab.user.Me;

@RestController
@RequestMapping("/api/experiments")
class ExperimentController {

	private final ExperimentService experiments;

	ExperimentController(ExperimentService experiments) {
		this.experiments = experiments;
	}

	@GetMapping
	List<Experiment> list(Me me) {
		return experiments.list(me.id());
	}

	@GetMapping("/{id}")
	Experiment get(Me me, @PathVariable UUID id) {
		return experiments.find(me.id(), id).orElseThrow(() -> ApiException.notFound("Experiment"));
	}

	/** Create or replace. The client picks the id, so retries and undo are safe. */
	@PutMapping("/{id}")
	Experiment put(Me me, @PathVariable UUID id, @Valid @RequestBody ExperimentInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return experiments.upsert(me.id(), id, body, source);
	}

	/** Makes the grow read-only, keeping all its data. */
	@PostMapping("/{id}/archive")
	Experiment archive(Me me, @PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return experiments.setArchived(me.id(), id, true, source);
	}

	@PostMapping("/{id}/unarchive")
	Experiment unarchive(Me me, @PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		return experiments.setArchived(me.id(), id, false, source);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(Me me, @PathVariable UUID id, @RequestParam(defaultValue = "false") boolean keepPlants,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		experiments.delete(me.id(), id, keepPlants, source);
	}

}
