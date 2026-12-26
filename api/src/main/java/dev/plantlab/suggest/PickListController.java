package dev.plantlab.suggest;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.suggest.PickLists.PickList;
import dev.plantlab.user.Me;

/** The lists screen: values kept on hand for media, suppliers and the rest, and values hidden from suggestions. */
@RestController
class PickListController {

	record Update(List<String> kept, List<String> hidden) {
	}

	private final PickLists lists;

	PickListController(PickLists lists) {
		this.lists = lists;
	}

	@GetMapping("/api/lists")
	Map<String, PickList> all(Me me) {
		return lists.all(me.id());
	}

	@PutMapping("/api/lists/{kind}")
	PickList put(Me me, @PathVariable String kind, @RequestBody Update body) {
		return lists.put(me.id(), kind, body.kept(), body.hidden());
	}

}
