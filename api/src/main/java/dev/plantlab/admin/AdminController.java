package dev.plantlab.admin;

import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.user.Me;

/** The admin page's data and actions. Signed-in admins only: everyone else gets a 403. */
@RestController
@RequestMapping("/api/admin")
class AdminController {

	record Reason(String reason) {
	}

	record Flag(Boolean on) {
		boolean value() {
			return Boolean.TRUE.equals(on);
		}
	}

	record Resolution(String action) {
	}

	private final AdminService admin;

	AdminController(AdminService admin) {
		this.admin = admin;
	}

	@GetMapping
	AdminService.Overview overview(Me me) {
		admin.requireAdmin(me.id());
		return admin.overview();
	}

	@PostMapping("/users/{id}/suspend")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void suspend(Me me, @PathVariable UUID id, @RequestBody Reason body) {
		admin.requireAdmin(me.id());
		admin.suspend(me.id(), id, body.reason());
	}

	@PostMapping("/users/{id}/unsuspend")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void unsuspend(Me me, @PathVariable UUID id) {
		admin.requireAdmin(me.id());
		admin.unsuspend(me.id(), id);
	}

	/** {@code {"on": true}} hides the lab's public link and keeps it hidden; false lets its owner share again. */
	@PutMapping("/users/{id}/public-blocked")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void blockPublic(Me me, @PathVariable UUID id, @RequestBody Flag body) {
		admin.requireAdmin(me.id());
		admin.blockPublicLab(me.id(), id, body.value());
	}

	@PutMapping("/users/{id}/admin")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void setAdmin(Me me, @PathVariable UUID id, @RequestBody Flag body) {
		admin.requireAdmin(me.id());
		admin.setAdmin(me.id(), id, body.value());
	}

	@DeleteMapping("/users/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(Me me, @PathVariable UUID id) {
		admin.requireAdmin(me.id());
		admin.deleteAccount(me.id(), id, null);
	}

	@PutMapping("/settings/signups-open")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void signups(Me me, @RequestBody Flag body) {
		admin.requireAdmin(me.id());
		admin.setSignupsOpen(me.id(), body.value());
	}

	@PostMapping("/reports/{id}/resolve")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void resolve(Me me, @PathVariable UUID id, @RequestBody Resolution body) {
		admin.requireAdmin(me.id());
		admin.resolveReport(me.id(), id, body.action());
	}

}
