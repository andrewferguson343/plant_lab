package dev.plantlab.lineage;

import java.util.UUID;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import dev.plantlab.user.Me;

@RestController
class LineageController {

	private final LineageService lineage;

	LineageController(LineageService lineage) {
		this.lineage = lineage;
	}

	/** Where something came from and what came of it. {@code type}: lot, grp, plant, stock or exp. */
	@GetMapping("/api/lineage/{type}/{id}")
	LineageService.Graph get(Me me, @PathVariable String type, @PathVariable UUID id) {
		return lineage.graph(me.id(), type, id);
	}

}
