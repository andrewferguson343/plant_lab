package dev.plantlab.account;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

import dev.plantlab.config.PlantLabProperties;

/**
 * The privacy policy at /privacy: Google asks for one before letting a site use its sign-in, and people signing up
 * deserve one. Served by the API rather than the UI so it reads without JavaScript and can show the contact address
 * from configuration ({@code plantlab.contact-email}).
 */
@RestController
class PrivacyController {

	private final String html;

	PrivacyController(PlantLabProperties properties) {
		String contact = properties.contact();
		String reach = contact.isEmpty() ? "through the site's operator"
				: "at <a href=\"mailto:" + HtmlUtils.htmlEscape(contact) + "\">" + HtmlUtils.htmlEscape(contact) + "</a>";
		this.html = PAGE.replace("{{reach}}", reach);
	}

	@GetMapping(path = "/privacy", produces = MediaType.TEXT_HTML_VALUE)
	String privacy() {
		return html;
	}

	private static final String PAGE = """
			<!doctype html>
			<html lang="en">
			<head>
			<meta charset="utf-8">
			<meta name="viewport" content="width=device-width, initial-scale=1">
			<title>Privacy · Seed &amp; Flask</title>
			<style>
			  body{margin:0;background:#f6f8f3;color:#14261c;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
			  header{background:#16402e;color:#f2f7ef;padding:18px 24px}
			  header a{color:#f2f7ef;font-weight:700;text-decoration:none}
			  main{max-width:720px;margin:0 auto;padding:32px 24px 64px}
			  h1{font-size:34px;line-height:1.2;margin:0 0 6px}
			  h2{font-size:21px;margin:32px 0 6px}
			  .mut{color:#56695d}
			  a{color:#1d6b45}
			  @media(prefers-color-scheme:dark){body{background:#0e1a14;color:#e4ede6}.mut{color:#9fb3a6}a{color:#c4ef4f}}
			</style>
			</head>
			<body>
			<header><a href="/">Seed &amp; Flask</a></header>
			<main>
			<h1>Privacy</h1>
			<p class="mut">Last updated December 22, 2026</p>

			<p>Seed &amp; Flask is a notebook for growing plants from seed and cuttings. This page says what it keeps about
			you, why, and how to get it back or get rid of it. The short version: it keeps what you put in, uses it only to
			show it back to you, and deletes all of it when you ask.</p>

			<h2>What it keeps</h2>
			<p><b>From your sign-in.</b> When you sign in with Google or GitHub, it receives and keeps your account's id at
			that provider, your name, and your email address if the provider says it's verified. It never sees your
			password.</p>
			<p><b>What you enter.</b> Your grows, plant groups, counts, notes, conditions, seed lots, plants, inventory, tasks
			and the photos you upload.</p>
			<p><b>To keep you signed in.</b> One session cookie. No other cookies, no analytics, no ads, no tracking.</p>

			<h2>What it does with it</h2>
			<p>Shows it back to you, on whichever device you sign in from. Nothing is sold, shared with advertisers or used to
			profile you. Your lab is private: nobody else who signs in can see it.</p>
			<p><b>What the person running the site sees.</b> To keep it running and spot abuse, the site's operator has a list
			of accounts: name, email address, when you joined and last signed in, how many grows, plants, log entries and
			photos your lab holds, and when things were added. Not what's in them: no names of grows, notes or photos.</p>
			<p><b>Unless you make it public.</b> If you turn on a public link for your lab, anyone with the link can see your
			grows, notes, photos, seed lots, plants and inventory, read-only. Your email address and tasks are never shown.
			Turn the link off and it stops working at once.</p>
			<p><b>Reports and moderation.</b> Anyone looking at a public lab can report it. A report keeps what they wrote,
			which lab, when, and who sent it if they were signed in. Their IP address is only used to limit how many
			reports come from one place, and isn't stored. An admin can turn off a lab's public link, or suspend an
			account: its owner is signed out and can't sign in, and the lab is kept, not deleted. What admins do is
			recorded with the name of the account it was about, and that record stays after the account is deleted.</p>

			<h2>Who else is involved</h2>
			<p>The sign-in provider you choose (Google or GitHub) handles signing in, under its own privacy policy. Pages load
			their fonts from Google Fonts, which sees your IP address when it sends them. The server and database are run by
			a hosting provider, who stores the data but doesn't use it.</p>

			<h2>Getting it back, and deleting it</h2>
			<p>In the app, open the account menu (your initial, top right):</p>
			<ul>
			  <li><b>Download my data</b> gives you everything in your lab as one JSON file.</li>
			  <li><b>Account and sharing, then Delete account</b> deletes your account and everything in your lab straight
			  away, except the admin record above. Database backups, if any, roll over and drop it within 30 days.</li>
			</ul>

			<h2>Children</h2>
			<p>Seed &amp; Flask isn't meant for children under 13, and doesn't knowingly keep anything about them.</p>

			<h2>Changes, and questions</h2>
			<p>If this policy changes, the date at the top changes with it. Questions, or anything you'd like removed: get in
			touch {{reach}}.</p>
			</main>
			</body>
			</html>
			""";

}
