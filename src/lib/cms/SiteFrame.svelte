<!--
  The site's preview in a frame, at a given page width scaled to fit, and the CMS's half of the
  «Editar en la web» protocol (site-frame.ts). With `url` it loads the site's own preview page and
  talks to it by postMessage. With only `srcdoc` it shows the CMS's approximation: no script runs in
  it (sandbox without allow-scripts), and the CMS listens to its clicks from here.
-->
<script lang="ts">
  import { APPROXIMATION_TARGETS, fromOurFrame, pickIn, readSiteMessage, type CmsMessage, type SiteMessage } from "./site-frame.ts";

  let {
    url = null,
    srcdoc = "",
    siteOrigin = null,
    width,
    editable = false,
    title,
    connected = $bindable(false),
    onselect,
  }: {
    url?: string | null;
    srcdoc?: string;
    siteOrigin?: string | null;
    width: number;
    editable?: boolean;
    title: string;
    /** The page can mark its blocks: the site answered the hello, or the approximation loaded. */
    connected?: boolean;
    onselect?: (message: SiteMessage) => void;
  } = $props();

  let frame = $state<HTMLIFrameElement | null>(null);
  let inner = $state<Document | null>(null);
  let stageWidth = $state(0);
  let stageHeight = $state(0);
  const approximation = $derived(!url);
  const scale = $derived(stageWidth > 0 ? Math.min(1, stageWidth / width) : 1);

  /** To the site's page only, at its exact origin. */
  function send(message: CmsMessage) {
    const target = frame?.contentWindow;
    if (target && !approximation && siteOrigin) target.postMessage(message, siteOrigin);
  }

  function loaded() {
    connected = false;
    if (!approximation) {
      send({ type: "ktg:hello" });
      return;
    }
    // Same origin as the CMS (allow-same-origin), with no script of its own.
    inner = frame?.contentDocument ?? null;
    if (!inner) return;
    const pick = (event: Event) => {
      if (!editable) return;
      const target = event.target as Element | null;
      const message = pickIn(target);
      if (target?.closest?.("a") || message) event.preventDefault();
      if (!message) return;
      event.stopPropagation();
      onselect?.(message);
    };
    inner.addEventListener("click", pick, true);
    inner.addEventListener("keydown", (e) => e.key === "Enter" && pick(e), true);
    connected = true;
  }

  // The marks: the site draws them itself after `ktg:mode`; the approximation gets the class here.
  $effect(() => {
    const on = editable;
    if (!connected) return;
    if (!approximation) {
      send({ type: "ktg:mode", on });
      return;
    }
    if (!inner) return;
    inner.documentElement.classList.toggle("ktg-editable", on);
    for (const el of inner.querySelectorAll(APPROXIMATION_TARGETS)) {
      if (on) el.setAttribute("tabindex", "0");
      else el.removeAttribute("tabindex");
    }
  });

  $effect(() => {
    if (approximation) return;
    const listen = (event: MessageEvent) => {
      if (!fromOurFrame(event, frame?.contentWindow, siteOrigin)) return;
      const message = readSiteMessage(event.data);
      if (!message) return;
      if (message.type === "ktg:ready") connected = true;
      else onselect?.(message);
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  });

  /** Reads the article again (after an autosave). The approximation redraws when `srcdoc` changes. */
  export function reload() {
    if (!url || !frame) return;
    if (connected) send({ type: "ktg:reload" });
    else frame.src = url;
  }
</script>

<div class="stage" bind:clientWidth={stageWidth} bind:clientHeight={stageHeight}>
  <div class="sizer" style:width="{width * scale}px" style:height="{stageHeight}px">
    {#if url}
      <iframe
        bind:this={frame}
        {title}
        src={url}
        onload={loaded}
        referrerpolicy="no-referrer"
        style:width="{width}px"
        style:height="{scale ? stageHeight / scale : stageHeight}px"
        style:transform="scale({scale})"
      ></iframe>
    {:else}
      <iframe
        bind:this={frame}
        {title}
        sandbox="allow-same-origin"
        {srcdoc}
        onload={loaded}
        style:width="{width}px"
        style:height="{scale ? stageHeight / scale : stageHeight}px"
        style:transform="scale({scale})"
      ></iframe>
    {/if}
  </div>
</div>

<style>
  /* A block, not a grid: its width comes from its container, never from the frame's page width. */
  .stage {
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .sizer {
    margin: 0 auto;
    overflow: hidden;
    border-radius: var(--ta-radius);
    box-shadow: 0 12px 40px -20px rgb(0 0 0 / 0.5);
    background: #fff;
  }
  iframe {
    display: block;
    border: 0;
    transform-origin: 0 0;
    background: #fff;
  }
</style>
