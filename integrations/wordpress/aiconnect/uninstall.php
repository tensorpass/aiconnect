<?php
/**
 * Removes the plugin's two settings, the site key and the developer ID, when the plugin is deleted from the
 * Plugins screen or with WP-CLI. Without it, both stay in the database, and a reinstall uses the old site key
 * and credits the old developer ID again without asking.
 *
 * @package AIConnect
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

require_once __DIR__ . '/includes/class-aiconnect-settings.php';

if ( is_multisite() ) {
	// A plugin is deleted for the whole network, so each site of it loses the settings. 'number' => 0 lists every
	// site, since get_sites() otherwise stops at 100.
	foreach ( get_sites( array( 'fields' => 'ids', 'number' => 0 ) ) as $aiconnect_site_id ) {
		switch_to_blog( $aiconnect_site_id );
		delete_option( AIConnect_Settings::OPTION );
		delete_option( AIConnect_Settings::DEV_OPTION );
		restore_current_blog();
	}
} else {
	delete_option( AIConnect_Settings::OPTION );
	delete_option( AIConnect_Settings::DEV_OPTION );
}
