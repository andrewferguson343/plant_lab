package dev.plantlab.admin;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.user.Me;

/** The admin page's data. Signed-in admins only: everyone else gets a 403. */
@RestController
class AdminController {

	private final AdminService admin;

	AdminController(AdminService admin) {
		this.admin = admin;
	}

	@GetMapping("/api/admin")
	AdminService.Overview overview(Me me) {
		admin.requireAdmin(me.id());
		return admin.overview();
	}

}
