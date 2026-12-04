import { useRef } from "react";
import { ACCEPTED_IMAGE_TYPES } from "../../services/image";
import Icon from "../common/Icon";

interface UploadAreaProps {
  preview: string | null;
  onSelect: (files: File[]) => void;
  onClear: () => void;
  disabled?: boolean;
}

/** 虚线框 + 拍照 / 相册两个入口（设计说明 §3.4.3） */
export default function UploadArea({ preview, onSelect, onClear, disabled = false }: UploadAreaProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const handleFiles = (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (list.length) onSelect(list);
  };

  if (preview) {
    return (
      <div className="relative overflow-hidden rounded-2xl bg-gray-900">
        <img src={preview} alt="你上传的动作照片" className="max-h-[300px] w-full object-contain" />
        {!disabled && (
          <button
            type="button"
            onClick={onClear}
            aria-label="删除照片重新选择"
            className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white backdrop-blur"
          >
            <Icon name="trash" className="h-3.5 w-3.5" />
            重选
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/40 px-4 py-7 text-center ${disabled ? "opacity-60" : ""}`}>
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand-500 shadow-sm" aria-hidden>
        <Icon name="camera" className="h-6 w-6" />
      </div>
      <p className="mt-3 text-[13px] font-medium text-gray-700">上传一张训练动作照片</p>
      <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
        侧面或斜前方 45°，能看见全身，光线充足
        <br />
        支持 JPG / PNG / WebP，不超过 10MB
      </p>

      <div className="mt-4 flex justify-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => cameraRef.current?.click()}
          className="flex items-center gap-1.5 rounded-full bg-brand-500 px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-brand-600 active:scale-95 disabled:opacity-50 motion-reduce:active:scale-100"
        >
          <Icon name="camera" className="h-3.5 w-3.5" />
          拍照
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => galleryRef.current?.click()}
          className="flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
        >
          <Icon name="image" className="h-3.5 w-3.5" />
          从相册选择
        </button>
      </div>

      <input
        ref={cameraRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
