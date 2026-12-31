#!/usr/bin/env bash
# The plugin end to end: WordPress at http://localhost:5046 with the plugin, a post to find, a post for members
# only, a page longer than one part of get_post, and a page per form of the chat, then the Playwright tests with the
# built AI Wallet and pretty permalinks, then the sign in tests again with plain permalinks, then the WooCommerce tests
# once WooCommerce and its products are in, once per stock display setting. Each run keeps its screenshots in
# test-results/<pass>.
# The stack and its volumes are removed on exit. Needs the SDK built (npm run build) and the wallet built in
# ../aiwallet, or AIWALLET_DIST.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
cd "$here"
"$here/scripts/package.sh" > /dev/null

trap 'docker compose --profile cli down -v' EXIT
docker compose up -d --wait

wp() {
  docker compose run --rm -T cli wp "$@"
}

# A password made for this run, which the editor test signs in with.
export WP_ADMIN_PASSWORD="$(openssl rand -hex 12)"
wp core install --url=http://localhost:5046 --title='Sourdough Club' --admin_user=admin \
  --admin_password="$WP_ADMIN_PASSWORD" --admin_email=admin@example.com --skip-email
wp rewrite structure '/%postname%/'
wp plugin activate aiconnect
wp option update aiconnect_dev_id CkGjwUJL7S9F2FYyvFnh1ShgznwmoafdqD2BXZMzNnca
wp post create --post_type=post --post_status=publish --post_title='Feeding a sourdough starter' \
  --post_content='<!-- wp:paragraph --><p>Feed the starter twice a day with equal weights of flour and water.</p><!-- /wp:paragraph -->'
wp post create --post_type=post --post_status=publish --post_title='Shaping a loaf' \
  --post_content='<!-- wp:heading --><h2>Shaping</h2><!-- /wp:heading --><!-- wp:paragraph --><p title="tension &gt; speed">Fold the dough&apos;s edges in.</p><!-- /wp:paragraph --><!-- wp:list --><ul><li>Fold</li><li>Roll</li></ul><!-- /wp:list -->'
wp post create --post_type=post --post_status=publish --post_title='Cold proofing for members' --tags_input=members \
  --post_content='<!-- wp:paragraph --><p>Proof the dough at 4 degrees for 14 hours.</p><!-- /wp:paragraph -->'
wp post create --post_type=post --post_status=draft --post_title='Draft about rye bread' \
  --post_content='This draft stays out of the tools.'
# An old pop-up, as Elementor saves it, and an FAQ entry, as an FAQ plugin keeps it, of e2e/page-templates.php.
wp post create --post_type=elementor_library --post_status=publish --post_title='Pop-up, summer 2024' \
  --post_content='<h2>Summer offer</h2><p>This week only: a baguette workshop for $12.</p>'
wp post create --post_type=e2e_faq --post_status=publish --post_title='Can I bring my own banneton?' \
  --post_content='<p>Yes, bring your own banneton to any class.</p>'
# A straight apostrophe in the title, which WordPress turns into the entity &#8217;.
wp post create --post_type=post --post_status=publish --post_title="Don't rush the proof" \
  --post_content='<!-- wp:paragraph --><p>Autolyse the flour and water for an hour before you add salt.</p><!-- /wp:paragraph -->'
# A short page in Chinese, whose words mostly hold two characters.
wp post create --post_type=page --post_status=publish --post_title='退课须知' \
  --post_content='<!-- wp:paragraph --><p>课程开始前四十八小时取消，可全额退款。</p><!-- /wp:paragraph -->'
# A page in Japanese that shares only です, "is", with a query about returns.
wp post create --post_type=page --post_status=publish --post_title='お問い合わせ' \
  --post_content='<!-- wp:paragraph --><p>電話の受付は平日の九時から五時までです。</p><!-- /wp:paragraph -->'
# A page longer than one part of get_post, whose answer comes after the first part.
questions="$(for n in $(seq 1 200); do
  printf '<!-- wp:paragraph --><p>Question %d: every class starts at nine and ends at noon.</p><!-- /wp:paragraph -->' "$n"
done)"
wp post create --post_type=page --post_status=publish --post_title='Class questions' \
  --post_content="$questions<!-- wp:paragraph --><p>Can I get a refund? Cancel up to 48 hours before a class for a full refund.</p><!-- /wp:paragraph -->"
# A long page where each word of a query also stands alone before the sentence that holds them together.
hours="$(for n in $(seq 1 200); do
  printf '<!-- wp:paragraph --><p>Day %d: the mill opens at nine and closes at noon.</p><!-- /wp:paragraph -->' "$n"
done)"
wp post create --post_type=page --post_status=publish --post_title='Kitchen hire' \
  --post_content="<!-- wp:paragraph --><p>The oven is hot by eight. The package by the door holds the key.</p><!-- /wp:paragraph -->$hours<!-- wp:paragraph --><p>A deposit holds your place.</p><!-- /wp:paragraph -->$hours<!-- wp:paragraph --><p>Tins are returned on Fridays.</p><!-- /wp:paragraph -->$hours<!-- wp:paragraph --><p>The deposit for the oven is returned two days after you hand back the key. The minimum age is 18.</p><!-- /wp:paragraph -->"
# A long German page whose answer holds a word of the query as the second half of a compound.
opening="$(for n in $(seq 1 200); do
  printf '<!-- wp:paragraph --><p>Tag %d: das Museum ist ab neun Uhr offen.</p><!-- /wp:paragraph -->' "$n"
done)"
wp post create --post_type=page --post_status=publish --post_title='Museum' \
  --post_content="<!-- wp:paragraph --><p>Karten und ein Abo gibt es an der Kasse.</p><!-- /wp:paragraph -->$opening<!-- wp:paragraph --><p>Für Eintrittskarten gilt: Rückgabe ist bis 48 Stunden vorher möglich.</p><!-- /wp:paragraph -->$opening<!-- wp:paragraph --><p>Das Jahresabo können Sie bis Mai kündigen.</p><!-- /wp:paragraph -->"
# A page in Burmese, whose vowels are combining marks, that holds two of the three words of a query.
wp post create --post_type=page --post_status=publish --post_title='အတန်း မေးခွန်းများ' \
  --post_content='<!-- wp:paragraph --><p>အတန်း မစမီ ၄၈ နာရီအလို ပယ်ဖျက်ပါက ငွေအပြည့် ပြန်အမ်းပါမည်။</p><!-- /wp:paragraph -->'
# An older post that holds three words of a query in its text, and 10 newer posts for each of those words alone.
wp post create --post_type=post --post_status=publish --post_date='2024-03-01 10:00:00' --post_title='Alpine walker' \
  --post_content='<!-- wp:paragraph --><p>Our waterproof leather boots for mountain walks.</p><!-- /wp:paragraph -->'
wp eval 'foreach ( range( 1, 10 ) as $n ) {
  foreach ( array( "Rubber boots" => "For the garden.", "Leather belt" => "With a steel buckle.", "Waterproof jacket" => "With a hood." ) as $title => $text ) {
    wp_insert_post( array( "post_title" => "$title $n", "post_content" => $text, "post_status" => "publish" ) );
  }
}'
# A page whose links are a booking button, a contact address, a telephone number, another page and a part of itself.
wp post create --post_type=page --post_status=publish --post_title='Book a visit' \
  --post_content='<!-- wp:paragraph --><p>The first visit to the bakery is free.</p><!-- /wp:paragraph --><!-- wp:buttons --><div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="https://calendly.com/club/first-visit"><strong>Book</strong> your free visit</a></div></div><!-- /wp:buttons --><!-- wp:paragraph --><p>Questions? <a href="tel:+15550100">Call us</a>, <a href="mailto:hello@club.example">write to us</a> or see <a href="/prices/">our prices</a> and <a href="#top">the top</a>.</p><!-- /wp:paragraph -->'
wp post create --post_type=page --post_status=publish --post_name=ask --post_title='Ask the club' \
  --post_content='[aiconnect_chat variant="inline" heading="Ask the club"]'
wp post create --post_type=page --post_status=publish --post_name=ask-block --post_title='Ask with the block' \
  --post_content='<!-- wp:aiconnect/chat {"variant":"popup","launcherLabel":"Ask the club"} /-->'

WP_PERMALINKS=pretty npx playwright test -c "$here/playwright.config.ts" --output "$here/test-results/pretty" "$@"

wp rewrite structure ''
WP_PERMALINKS=plain npx playwright test -c "$here/playwright.config.ts" --output "$here/test-results/plain" \
  signIn "$@"

# WooCommerce 10.7.1, the last version that runs on the WordPress 6.8 of compose.yaml, with a product for each way
# a shop shows a price and its stock, on pretty permalinks again, which the address of the MCP server needs.
wp rewrite structure '/%postname%/'
wp plugin install woocommerce --version=10.7.1 --activate
product() {
  wp wc product create --user=admin --porcelain "$@"
}
# The Cap's short description runs past the 40 words a search gives of it, and get_post gives it whole.
cap="$(product --name='Trail Runner Cap' --regular_price=25 \
  --short_description='A light cap for long runs in the sun, with a soft brim that folds into a pocket, a mesh panel on each side, a dark underside against glare, a strap that adjusts with one hand and a band that dries fast. Fits heads from 54 to 61 cm. Free repairs for five years.')"
# A short description as long as a pasted manual, 9,200 characters, which get_post stops at the 8,000 of one part.
product --name='Shop Manual' --regular_price=10 --short_description="$(printf 'The manual says zebra. %.0s' $(seq 400))"
product --name='Trail Runner Shoes' --regular_price=120 --sale_price=89 --manage_stock=true --stock_quantity=14 \
  --description='Lightweight trail running shoes with a grippy outsole for wet paths.'
socks="$(product --name='Trail Runner Socks' --regular_price=15 --in_stock=false)"
shirt="$(product --name='Trail Runner Shirt' --type=variable \
  --attributes='[{"name":"Size","options":["S","M","L"],"variation":true}]')"
wp wc product_variation create "$shirt" --user=admin --regular_price=30 --attributes='[{"name":"Size","option":"S"}]'
wp wc product_variation create "$shirt" --user=admin --regular_price=32 --in_stock=false \
  --attributes='[{"name":"Size","option":"M"}]'
wp wc product_variation create "$shirt" --user=admin --regular_price=35 --attributes='[{"name":"Size","option":"L"}]'
product --name='Trail Runner Kit' --type=grouped --grouped_products="[$cap,$socks]"
product --name='Trail Runner Laces' --regular_price=5 --manage_stock=true --stock_quantity=2
# e2e/hidden-prices.php hides the price of these two, as a plugin that hides prices does.
product --name='Trail Runner Gloves' --regular_price=40 --sale_price=30 --manage_stock=true --stock_quantity=5
product --name='Trail Runner Poles' --regular_price=60
# Two gift cards the shop shows in its search results only and hides everywhere, which WooCommerce's search leaves out.
product --name='Gift card search' --regular_price=20 --catalog_visibility=search
product --name='Gift card staff' --regular_price=20 --catalog_visibility=hidden

# The WooCommerce tests, once for each stock display setting of the shop, which the pass names in WP_WOOCOMMERCE.
for format in always low_amount no_amount; do
  wp option update woocommerce_stock_format "${format/always/}"
  WP_WOOCOMMERCE="$format" npx playwright test -c "$here/playwright.config.ts" \
    --output "$here/test-results/woocommerce-$format" woocommerce.e2e "$@"
done

# Then with taxes on and each visitor located by country, where a page adds the tax of the visitor's country.
# A new shop shows its visitors a coming soon page in place of its products until it is launched.
wp option update woocommerce_coming_soon no
wp option update woocommerce_calc_taxes yes
wp option update woocommerce_tax_display_shop incl
wp option update woocommerce_default_customer_address geolocation
wp wc tax create --user=admin --country=DE --rate=19 --name=VAT
wp wc tax create --user=admin --country=FR --rate=20 --name=VAT
WP_WOOCOMMERCE=taxes npx playwright test -c "$here/playwright.config.ts" \
  --output "$here/test-results/woocommerce-taxes" woocommerce.e2e "$@"
