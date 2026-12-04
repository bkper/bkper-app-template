import "@awesome.me/webawesome/dist/components/button/button.js";
import "@awesome.me/webawesome/dist/components/callout/callout.js";
import "@awesome.me/webawesome/dist/components/card/card.js";
import "@awesome.me/webawesome/dist/components/spinner/spinner.js";
import { Schema } from "effect";
import { Html } from "effect/ui/html";

const Variant = Schema.Literals(["brand", "neutral", "success", "warning", "danger"]);
const Appearance = Schema.Literals(["accent", "filled", "outlined", "filled-outlined", "plain"]);
const Size = Schema.Literals(["xs", "s", "m", "l", "xl"]);

export const WaButton = Html.customElement({
    tag: "wa-button",
    properties: { variant: Variant, appearance: Appearance, size: Size },
});

export const WaCallout = Html.customElement({
    tag: "wa-callout",
    properties: { variant: Variant, appearance: Appearance, size: Size },
});

export const WaCard = Html.customElement({
    tag: "wa-card",
    properties: { appearance: Appearance },
});

export const WaSpinner = Html.customElement({ tag: "wa-spinner" });
