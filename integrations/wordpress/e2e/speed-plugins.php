<?php
/**
 * Plugin Name: Speed plugins (AI Connect end to end test)
 * Description: Stands in for WP-Optimize, SiteGround's Speed Optimizer and W3 Total Cache, which serve a copy of each script that no plugin takes out through their filters.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

/**
 * Adds to the address of a script each filter that leaves it to be copied, or nobody.
 *
 * @param string $src    The script's address.
 * @param string $handle The script's handle.
 */
function aiconnect_e2e_copy_script( string $src, string $handle ): string {
	// phpcs:disable WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound, WordPress.NamingConventions.ValidHookName.UseUnderscores -- The filters of those plugins.
	$copied = array();
	foreach ( array( 'wp-optimize-minify-default-exclusions', 'sgo_js_minify_exclude', 'sgo_javascript_combine_exclude' ) as $filter ) {
		// What another filter left without a list goes on as it came: WP-Optimize then keeps its own exclusions.
		$copied[ $filter ] = ! in_array( $handle, apply_filters( $filter, array() ), true ) || null !== apply_filters( $filter, null );
	}
	$copied['w3tc'] = apply_filters( 'w3tc_minify_js_do_tag_minification', true, "<script src='$src'></script>" );
	// phpcs:enable
	$by = implode( ',', array_keys( array_filter( $copied ) ) );
	return add_query_arg( 'copied-by', '' === $by ? 'nobody' : $by, $src );
}
add_filter( 'script_loader_src', 'aiconnect_e2e_copy_script', 10, 2 );
