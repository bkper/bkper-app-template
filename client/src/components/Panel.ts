import type { Html } from "effect/ui/html";
import { WaButton, WaCallout, WaCard, WaSpinner } from "../kit/web-awesome.ts";

/** The centered column every screen of the app sits in. */
export const Container = <M>(h: Html.H<M>) => h.div.class("container");

/** An outlined card. */
export const Card = <M>(h: Html.H<M>) => WaCard(h).appearance("outlined");

/** A card headed by what it shows: a small label, a title and a line under it. */
export const Panel = <M>(
    h: Html.H<M>,
    header: { readonly eyebrow: string; readonly title: string; readonly subtitle: string },
) =>
    Card(h).children(
        h.div
            .class("panel-header")
            .attr("slot", "header")
            .children(
                h.p.class("eyebrow").children(header.eyebrow),
                h.h1(header.title),
                h.p.class("subtitle").children(header.subtitle),
            ),
    );

/** A card that says its content is loading. */
export const LoadingCard = <M>(h: Html.H<M>) =>
    Card(h).children(
        h.div.class("loading-content").attr("role", "status").children(WaSpinner(h), h.span("Loading...")),
    );

/** A short message in a card, such as an empty list or why something could not load. */
export const Notice = <M>(h: Html.H<M>, message: string, variant: "neutral" | "danger" = "neutral") =>
    WaCallout(h).variant(variant).appearance("outlined").size("s").children(message);

/** The button that leaves a screen for the Book list. */
export const BackToBooks = <M>(h: Html.H<M>, onClick: M) =>
    WaButton(h)
        .class("back-action")
        .variant("brand")
        .appearance("plain")
        .on("click", onClick)
        .children("← Back to books");
