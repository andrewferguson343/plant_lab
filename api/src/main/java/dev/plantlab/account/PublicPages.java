package dev.plantlab.account;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** /u/{handle} is the UI (it reads the handle from the path and shows that lab read-only). */
@Controller
class PublicPages {

	@GetMapping({ "/u/{handle}", "/u/{handle}/" })
	String lab() {
		return "forward:/index.html";
	}

}
