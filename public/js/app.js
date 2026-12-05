(() => {
  const form = document.getElementById("download-form");
  const input = document.getElementById("url-input");
  const submitBtn = document.getElementById("submit-btn");
  const sampleBtn = document.getElementById("sample-btn");
  const statusMsg = document.getElementById("status-msg");

  const resultCard = document.getElementById("result-card");
  const resultVideo = document.getElementById("result-video");
  const resultMode = document.getElementById("result-mode");
  const resultTitle = document.getElementById("result-title");
  const resultAuthor = document.getElementById("result-author");
  const resultDuration = document.getElementById("result-duration");
  const formatsList = document.getElementById("formats-list");

  const SAMPLE_BLOCKLIST = [
    "forbiggerblazes.mp4",
    "commondatastorage.googleapis.com/gtv-videos-bucket/sample/"
  ];

  const DEFAULT_SAMPLE_URL =
    "https://www.tiktok.com/@elcartografo_es/video/7715155048388414742?is_from_webapp=1&sender_device=pc";

  function setStatus(text, isError = false) {
    if (!statusMsg) return;
    statusMsg.textContent = text;
    statusMsg.classList.toggle("is-error", Boolean(isError));
  }

  function isBlockedSampleUrl(url = "") {
    const normalized = String(url).trim().toLowerCase();
    if (!normalized) return true;
    return SAMPLE_BLOCKLIST.some((blocked) => normalized.includes(blocked));
  }

  function clearVideo() {
    if (!resultVideo) return;
    resultVideo.onerror = null;
    resultVideo.pause();
    resultVideo.removeAttribute("src");
    resultVideo.removeAttribute("poster");
    resultVideo.load();
  }

  function hideResultCard() {
    clearVideo();
    if (formatsList) formatsList.innerHTML = "";
    if (resultCard) resultCard.classList.add("hidden");
  }

  async function triggerFileDownload(fmt) {
    const downloadUrl = fmt?.downloadUrl;
    const directUrl = fmt?.directUrl;
    const labelText = fmt?.label || fmt?.id || "Archivo";

    if (!downloadUrl || downloadUrl === "#") return;

    setStatus(`Preparando descarga de "${labelText}"...`);

    try {
      const response = await fetch(downloadUrl, { method: "GET" });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(
          errPayload?.error ||
            `No se pudo descargar el archivo (HTTP ${response.status}).`
        );
      }

      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        throw new Error("El archivo descargado está vacío.");
      }

      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const fileName = match?.[1] || "tiktok-video.mp4";

      const blobUrl = URL.createObjectURL(blob);
      const tempLink = document.createElement("a");
      tempLink.href = blobUrl;
      tempLink.download = fileName;
      document.body.appendChild(tempLink);
      tempLink.click();
      tempLink.remove();

      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      setStatus(`Descarga iniciada: ${fileName}`);
    } catch (error) {
      if (directUrl && /^https?:\/\//i.test(directUrl)) {
        window.open(directUrl, "_blank", "noopener,noreferrer");
        setStatus(
          "El servidor fue bloqueado (403); se abrió el enlace directo en una pestaña nueva.",
          true
        );
        return;
      }

      setStatus(
        error?.message || "Ocurrió un error al descargar el archivo.",
        true
      );
    }
  }

  function renderFormats(formats = [], hasDistinctHd = true) {
    if (!formatsList) return;
    formatsList.innerHTML = "";

    if (!Array.isArray(formats) || formats.length === 0) return;

    formats.forEach((fmt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn--primary format-btn";

      let labelText = fmt?.label || fmt?.id || "Descargar";
      if (fmt?.id === "hd_no_watermark" && !hasDistinctHd) {
        labelText = "Video (mismo enlace que normal)";
      }

      const ext = fmt?.ext ? String(fmt.ext).toUpperCase() : "";
      const metaText = [ext, fmt?.quality].filter(Boolean).join(" • ");

      btn.textContent = metaText ? `${labelText} (${metaText})` : labelText;

      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await triggerFileDownload(fmt);
        } finally {
          btn.disabled = false;
        }
      });

      formatsList.appendChild(btn);
    });
  }

  function renderResult(data) {
    const candidateUrl =
      data?.previewUrl ||
      data?.streams?.hd_no_watermark ||
      data?.streams?.standard ||
      "";
    const canPlayPreview = !isBlockedSampleUrl(candidateUrl);

    if (resultCard) {
      resultCard.classList.remove("hidden");
    }

    if (resultMode) {
      resultMode.textContent = "LIVE";
      resultMode.classList.remove("is-fallback");
    }

    if (resultTitle) {
      resultTitle.textContent = data?.title || `Clip de TikTok (${data?.id || ""})`;
    }

    if (resultAuthor) {
      resultAuthor.textContent = data?.author || "@creador_tiktok";
    }

    if (resultDuration) {
      resultDuration.textContent = data?.duration
        ? `Duración: ${data.duration}`
        : "Duración: 00:00";
    }

    if (resultVideo) {
      resultVideo.onerror = null;
      if (data?.thumbnail && !isBlockedSampleUrl(data.thumbnail)) {
        resultVideo.poster = data.thumbnail;
      } else {
        resultVideo.removeAttribute("poster");
      }

      if (canPlayPreview) {
        resultVideo.onerror = () => {
          setStatus(
            "La vista previa del video está bloqueada por TikTok, pero se muestra la portada.",
            true
          );
        };
        resultVideo.src = candidateUrl;
        resultVideo.load();
      } else {
        resultVideo.removeAttribute("src");
        resultVideo.load();
      }
    }

    renderFormats(data?.formats, Boolean(data?.hasDistinctHd));
    setStatus("Enlace listo. Revisa la vista previa o elige un formato para descargar.");
  }

  async function searchVideo(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url) {
      hideResultCard();
      setStatus("Pega primero un enlace válido de TikTok.", true);
      input?.focus();
      return;
    }

    hideResultCard();
    if (submitBtn) submitBtn.disabled = true;
    setStatus("Buscando información del video...");

    try {
      const response = await fetch("/api/info", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ url })
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok || !payload?.data) {
        throw new Error(
          payload?.error || "No se pudo consultar la información del enlace."
        );
      }

      renderResult(payload.data);
    } catch (error) {
      hideResultCard();
      setStatus(
        error?.message || "Ocurrió un error al consultar el enlace.",
        true
      );
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    searchVideo(input?.value);
  });

  submitBtn?.addEventListener("click", (event) => {
    if (!form) {
      event.preventDefault();
      searchVideo(input?.value);
    }
  });

  sampleBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    if (input) {
      input.value = DEFAULT_SAMPLE_URL;
    }
    searchVideo(DEFAULT_SAMPLE_URL);
  });
})();