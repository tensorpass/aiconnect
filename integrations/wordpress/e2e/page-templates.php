<?php
/**
 * Plugin Name: Page templates (AI Connect end to end test)
 * Description: Stands in for a page builder such as Elementor, which keeps the templates, headers and pop-ups its editor saves in a public post type that it leaves out of the site's search.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registers the templates' post type with the two arguments Elementor gives its own that matter to a search.
 */
function aiconnect_e2e_register_templates(): void {
	register_post_type(
		'e2e_template',
		array(
			'label'               => 'Templates',
			'public'              => true,
			'exclude_from_search' => true,
		)
	);
}

add_action( 'init', 'aiconnect_e2e_register_templates' );
