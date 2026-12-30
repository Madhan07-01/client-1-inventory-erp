/**
 * Safely opens an HTML document for printing via a popup window when available,
 * falling back to a hidden same-origin HTML iframe if `window.open` is missing,
 * overridden by a browser extension, throws, or is blocked by a pop-up blocker.
 */
export function printViaHiddenIframe(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);

    let printed = false;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 500);
    };

    const triggerPrint = () => {
      if (printed) return;
      printed = true;
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          reject(new Error("Print frame unavailable."));
          return;
        }
        win.addEventListener("afterprint", cleanup, { once: true });
        // Keep the iframe alive long enough for print preview even if afterprint doesn't fire.
        window.setTimeout(cleanup, 60000);
        win.focus();
        win.print();
        resolve();
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    try {
      const doc = iframe.contentDocument;
      if (!doc) {
        cleanup();
        reject(new Error("Print frame document unavailable."));
        return;
      }
      iframe.addEventListener("load", () => window.setTimeout(triggerPrint, 250), { once: true });
      doc.open();
      doc.write(html);
      doc.close();
      if (doc.readyState === "complete") {
        window.setTimeout(triggerPrint, 250);
      } else {
        window.setTimeout(triggerPrint, 600);
      }
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}

export async function printHtmlDocument(
  html: string,
  options?: { popupFeatures?: string; autoClosePopup?: boolean },
): Promise<void> {
  const popupFeatures = options?.popupFeatures ?? "width=900,height=1200";
  let printWindow: Window | null = null;

  try {
    if (typeof window !== "undefined" && typeof window.open === "function") {
      printWindow = window.open("", "_blank", popupFeatures);
    }
  } catch {
    printWindow = null;
  }

  if (!printWindow) {
    await printViaHiddenIframe(html);
    return;
  }

  try {
    let printed = false;
    const triggerPrint = () => {
      if (printed || printWindow!.closed) return;
      printed = true;
      printWindow!.focus();
      printWindow!.print();
      if (options?.autoClosePopup) {
        window.setTimeout(() => {
          try {
            printWindow!.close();
          } catch {
            // noop
          }
        }, 100);
      }
    };

    printWindow.addEventListener("load", () => window.setTimeout(triggerPrint, 250), {
      once: true,
    });
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();

    if (printWindow.document.readyState === "complete") {
      window.setTimeout(triggerPrint, 250);
    } else {
      window.setTimeout(triggerPrint, 600);
    }
  } catch {
    try {
      printWindow.close();
    } catch {
      // noop
    }
    await printViaHiddenIframe(html);
  }
}
