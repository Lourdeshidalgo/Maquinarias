// Dibujo de un despiece: puede ser una imagen o un PDF (se usa en el navegador).

/** El dibujo del despiece es un PDF (y no una imagen). */
export const esPdf = (url: string | null | undefined) => !!url && /\.pdf(\?|#|$)/i.test(url);
