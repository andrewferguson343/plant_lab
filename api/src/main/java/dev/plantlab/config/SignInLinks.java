package dev.plantlab.config;

import java.util.List;

/** More ways to sign in than the OAuth providers, listed on the sign-in screen: the development accounts. */
public interface SignInLinks {

	/** A sign-in button: where it goes and what it says. */
	record SignIn(String id, String name, String url) {
	}

	List<SignIn> signInLinks();

}
