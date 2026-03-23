window.SendSafeNotify = (function () {
    "use strict";

    function ensureHost() {
        let host = document.getElementById("sendSafeToastHost");
        if (!host) {
            host = document.createElement("div");
            host.id = "sendSafeToastHost";
            host.style.position = "fixed";
            host.style.top = "20px";
            host.style.right = "20px";
            host.style.zIndex = "99999";
            host.style.display = "flex";
            host.style.flexDirection = "column";
            host.style.gap = "10px";
            host.style.maxWidth = "360px";
            document.body.appendChild(host);
        }
        return host;
    }

    function show(message, type) {
        const host = ensureHost();

        const toast = document.createElement("div");
        toast.style.background = "#ffffff";
        toast.style.borderLeft = type === "error" ? "5px solid #dc3545" : type === "success" ? "5px solid #198754" : "5px solid #0d6efd";
        toast.style.boxShadow = "0 8px 24px rgba(0,0,0,0.12)";
        toast.style.borderRadius = "10px";
        toast.style.padding = "14px 16px";
        toast.style.fontSize = "14px";
        toast.style.color = "#212529";
        toast.style.opacity = "0";
        toast.style.transform = "translateY(-10px)";
        toast.style.transition = "all 0.25s ease";

        toast.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                <div style="flex:1;">${message}</div>
                <button type="button" style="border:none;background:none;font-size:18px;line-height:1;cursor:pointer;">&times;</button>
            </div>
        `;

        const closeBtn = toast.querySelector("button");
        closeBtn.addEventListener("click", function () {
            toast.remove();
        });

        host.appendChild(toast);

        requestAnimationFrame(function () {
            toast.style.opacity = "1";
            toast.style.transform = "translateY(0)";
        });

        setTimeout(function () {
            toast.style.opacity = "0";
            toast.style.transform = "translateY(-10px)";
            setTimeout(function () {
                if (toast.parentNode) {
                    toast.parentNode.removeChild(toast);
                }
            }, 250);
        }, 4000);
    }

    return {
        success: function (message) { show(message, "success"); },
        error: function (message) { show(message, "error"); },
        info: function (message) { show(message, "info"); }
    };
})();