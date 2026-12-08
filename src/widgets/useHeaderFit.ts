import { useLayoutEffect, type RefObject } from "react";

// Hide the visual label before crowding actions; the icon and accessible name stay.
export function useHeaderFit(
  root: RefObject<HTMLDivElement | null>,
  widget: string,
) {
  useLayoutEffect(() => {
    const slot = root.current,
      label = slot?.querySelector<HTMLElement>(".widget-title-text");
    if (!slot || !label) return;
    const button = label.closest<HTMLElement>("[data-widget-title]");
    if (!button) return;
    const header = button.parentElement?.classList.contains("discord-heading")
      ? button.parentElement
      : button.closest<HTMLElement>(".card-heading") || button;
    if (header === button) {
      slot.dataset.titleCollapsed = "false";
      return;
    }
    let frame = 0;
    const measure = () => {
      const sample = document.createElement("span");
      sample.textContent = label.textContent;
      sample.style.cssText =
        "position:fixed;left:-10000px;visibility:hidden;display:inline-block;white-space:nowrap;width:max-content;max-width:none";
      sample.style.font = getComputedStyle(label).font;
      document.body.append(sample);
      const textWidth = sample.getBoundingClientRect().width;
      sample.remove();
      const style = getComputedStyle(button),
        row = getComputedStyle(header);
      const icon =
        button.querySelector<HTMLElement>(".service-icon") ||
        button.querySelector("svg");
      const iconWidth = icon?.getBoundingClientRect().width || 0;
      const nameWidth =
        textWidth +
        iconWidth +
        (iconWidth ? parseFloat(style.columnGap) || 0 : 0);
      const siblings = Array.from(header.children).filter((e) => e !== button);
      let used = 0,
        count = 0;
      for (const child of siblings) {
        if (
          !(child instanceof HTMLElement) ||
          getComputedStyle(child).display === "none"
        )
          continue;
        if (child.classList.contains("calendar-date-nav")) {
          used +=
            Array.from(child.querySelectorAll(".icon-button")).reduce(
              (sum, e) => sum + e.getBoundingClientRect().width,
              0,
            ) + 80;
        } else
          used += Math.max(
            child.scrollWidth,
            child.getBoundingClientRect().width,
          );
        count++;
      }
      const available =
        header.clientWidth -
        (parseFloat(row.paddingLeft) || 0) -
        (parseFloat(row.paddingRight) || 0);
      const collapsed =
        available > 0 &&
        nameWidth + used + count * (parseFloat(row.columnGap) || 0) >
          available + 1;
      slot.dataset.titleCollapsed = String(collapsed);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(slot);
    observer.observe(header);
    const mutations = new MutationObserver(schedule);
    mutations.observe(header, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutations.disconnect();
    };
  }, [root, widget]);
}
