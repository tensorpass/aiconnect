@tensorpass/aiconnect-design
The design tokens and marks shared by the AI Connect connect window, the AI Wallet browser extension, the TensorPass app and https://tensorpass.app.
This package includes tokens.css, the TensorPass mark (brand-mark), provider marks (provider-marks), key card colours (card-tints) and room meter colours (room-color).
@tensorpass/aiconnect-react installs this package automatically, so sites using it do not need to add it separately.
Using the design tokens
To use the design tokens in a page, import tokens.css:
@import "@tensorpass/aiconnect-design/tokens.css";
You can also override individual tokens by setting new values on :root or another parent element.
For example, to change the accent colour and default corner radius:
:root {
  --aic-accent: #174ea6;
  --aic-radius: 16px;
}
The default theme uses the light palette. Set data-aic-theme="dark" to use the dark palette or data-aic-theme="auto" to follow the system colour preference.
Design tokens
The following table lists the design tokens defined in tokens.css and what each one controls.
Token	Description
--aic-font	Main font used across the interface.
--aic-mono	Monospace font used for fixed-width text.
--aic-ink	Primary text colour.
--aic-muted	Colour for secondary text.
--aic-surface	Background colour for panels and other surfaces.
--aic-ground	Main interface background colour.
--aic-border	Colour used for borders and dividers.
--aic-accent	Main accent colour.
--aic-accent-ink	Text colour used on accent-coloured backgrounds.
--aic-cyan	Main cyan colour.
--aic-cyan-soft	Soft cyan colour for subtle highlights.
--aic-cyan-faint	Very light cyan colour for subtle backgrounds.
--aic-halo	Colour used for glow and halo effects.
--aic-chip	Background colour for chips and labels.
--aic-chip-ink	Text colour for chips and labels.
--aic-stripe	Colour used for striped elements.
--aic-danger	Colour used for error and danger states.
--aic-focus	Colour used for focus indicators.
--aic-field-edge	Border colour for input fields.
--aic-backdrop	Overlay colour behind modal elements.
--aic-shadow	Shadow used to add depth to interface elements.
--aic-radius	Default corner radius.
--aic-width	General interface width.
--aic-panel-width	Width of interface panels.
--aic-popup-width	Width of popup windows.
--aic-popup-height	Height of popup windows.
--aic-inline-height	Height of inline interface elements.
--aic-page-width	Maximum width of the page layout.
--aic-layer	Stacking level used to control which elements appear above others.
License
Apache License 2.0. The names AI Connect, AI Wallet and TensorPass and the TensorPass mark are not licensed.
