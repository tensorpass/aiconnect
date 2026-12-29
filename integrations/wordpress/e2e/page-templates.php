<?php
/**
 * Plugin Name: Page templates and FAQ entries (AI Connect end to end test)
 * Description: Stands in for Elementor, which keeps the templates, headers and pop-ups its editor saves in the public post type elementor_library, and for an FAQ plugin such as Helpie FAQ, which keeps its entries in a public post type. Both leave their posts out of the site's search.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registers Elementor's templates' post type by its own name and an FAQ plugin's, each with the two arguments that
 * matter to a search, as those plugins give them.
 */
function aiconnect_e2e_register_templates(): void {
	register_post_type(
		'elementor_library',
		array(
			'label'               => 'Templates',
			'public'              => true,
			'exclude_from_search' => true,
		)
	);
	register_post_type(
		'e2e_faq',
		array(
			'label'               => 'FAQ',
			'public'              => true,
			'exclude_from_search' => true,
		)
	);
}

add_action( 'init', 'aiconnect_e2e_register_templates' );
