/**
 * 图片预处理 — 对应《前端设计说明》§7.5
 * 客户端先压缩（长边 1600 px、JPEG 0.8），再校验 ≤ 10 MB。
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp";

export interface PreparedImage {
  /** 本地预览地址，组件卸载时记得 revoke */
  previewUrl: string;
  /** 压缩后的文件，接真实上传时直接塞进 FormData */
  blob: Blob;
  name: string;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片读取失败"));
    img.src = url;
  });
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("只支持 JPG、PNG、WebP 格式的图片");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("图片超过 10MB，请换一张小一点的");
  }

  const sourceUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(sourceUrl);
    const longEdge = Math.max(img.width, img.height);
    const scale = Math.min(1, 1600 / longEdge);

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("当前浏览器不支持图片压缩");

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("图片压缩失败"))),
        "image/jpeg",
        0.8
      );
    });

    if (blob.size > MAX_UPLOAD_BYTES) {
      throw new Error("图片超过 10MB，请换一张小一点的");
    }

    return { previewUrl: URL.createObjectURL(blob), blob, name: file.name };
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}
