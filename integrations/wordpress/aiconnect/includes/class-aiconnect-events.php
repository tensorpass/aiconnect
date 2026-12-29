<?php
/**
 * When and where an event of The Events Calendar takes place and what it costs, as its page shows them, for the
 * event's entry in the MCP tools. The Events Calendar keeps them in post meta and its templates print them outside the
 * content, so without them the tools gave an event the day its page was published as its only date. A site without
 * The Events Calendar gets nothing from this class.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

final class AIConnect_Events {

	/**
	 * The event's start and end in the time zone its page uses, its venue with the address, and its cost, each only
	 * when the event has it. An all day event gives days without a time. Nothing for a post that is not an event.
	 *
	 * @param WP_Post $post The loop's current post.
	 */
	public static function event_fields( WP_Post $post ): array {
		$event = 'tribe_events' === $post->post_type && function_exists( 'tribe_get_event' ) ? tribe_get_event( $post ) : null;
		if ( ! $event || ! $event->dates->start_display ) {
			return array();
		}
		$fields = self::dates( $event ) + array(
			'venue' => self::venue( $post->ID ),
			'cost'  => self::text( (string) tribe_get_cost( $post->ID, true ) ),
		);
		return array_filter( $fields, 'strlen' );
	}

	/**
	 * What the tools' descriptions add on a site with events, so the visitor's model knows which date is the event's.
	 */
	public static function note(): string {
		if ( ! function_exists( 'tribe_get_event' ) ) {
			return '';
		}
		return ' An event gives starts and ends, the time it takes place, in place of the date a post was published, with its venue and cost when it has them.';
	}

	/**
	 * The start and the end. An event that ends when it starts has no end on its page, so it gives none.
	 *
	 * @param WP_Post $event The event, as tribe_get_event() decorates it.
	 */
	private static function dates( WP_Post $event ): array {
		if ( $event->all_day ) {
			// The last day comes from The Events Calendar, since a site's day may end after midnight.
			return array(
				'starts' => $event->dates->start_display->format( 'Y-m-d' ),
				'ends'   => tribe_get_display_end_date( $event->ID, false, 'Y-m-d' ),
			);
		}
		$starts = $event->dates->start_display->format( 'Y-m-d H:i T' );
		$ends   = $event->dates->end_display->format( 'Y-m-d H:i T' );
		return array(
			'starts' => $starts,
			'ends'   => $ends === $starts ? '' : $ends,
		);
	}

	/**
	 * The venue's name and address on one line. Nothing for a venue that is not published, which The Events Calendar
	 * itself hides only from 6.18.6 on, and the name alone for a venue behind a password, as on the event's page.
	 *
	 * @param int $id The event's id.
	 */
	private static function venue( int $id ): string {
		$venue = tribe_get_venue_id( $id );
		if ( ! $venue || 'publish' !== get_post_status( $venue ) ) {
			return '';
		}
		$parts = array( tribe_get_venue( $id ) );
		if ( ! post_password_required( $venue ) ) {
			array_push( $parts, tribe_get_address( $id ), tribe_get_city( $id ), tribe_get_region( $id ), tribe_get_zip( $id ), tribe_get_country( $id ) );
		}
		return implode( ', ', array_filter( array_map( fn( $part ) => self::text( (string) $part ), $parts ), 'strlen' ) );
	}

	private static function text( string $html ): string {
		return trim( html_entity_decode( wp_strip_all_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
	}
}
