export const copyToClipboard = async (
    text: string,
    container?: HTMLElement | null,
): Promise<boolean> => {
    // 1. Try modern async clipboard API
    if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            console.warn('Modern clipboard API failed:', err);
        }
    }

    // 2. Fallback to execCommand (iOS/WKWebView compatible)
    return new Promise((resolve) => {
        try {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.setAttribute("aria-hidden", "true");

            // Avoid scrolling to bottom or iOS auto-zoom
            textArea.style.position = "fixed";
            textArea.style.top = "0";
            textArea.style.left = "0";
            textArea.style.opacity = "0";
            textArea.style.pointerEvents = "none";
            textArea.style.fontSize = "16px";

            // Mount inside any active modal/dialog so focus traps (e.g. React Aria FocusScope)
            // do not steal focus away from the temporary textarea before execCommand('copy').
            const mountTarget =
                container ??
                document.activeElement?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]') ??
                document.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]') ??
                document.body;

            mountTarget.appendChild(textArea);

            // iOS Safari requires focus before selection
            textArea.focus();
            textArea.select();

            // Explicit selection for iOS
            try {
                textArea.setSelectionRange(0, 999999);
            } catch {
                // Ignore, may throw on some browsers
            }

            const successful = document.execCommand('copy');
            mountTarget.removeChild(textArea);
            resolve(successful);
        } catch (err) {
            console.warn('execCommand fallback failed:', err);
            resolve(false);
        }
    });
};
