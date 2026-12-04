import { Link } from "react-router-dom";

/** 首屏欢迎卡：有第一条消息后不再显示（设计说明 §3.4.1） */
export default function WelcomeCard() {
  return (
    <div className="px-4 pt-6">
      <div className="rounded-2xl border border-brand-100 bg-gradient-to-b from-brand-50 to-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500 text-2xl shadow-sm" aria-hidden>
            🏋️
          </div>
          <div>
            <p className="text-base font-semibold text-gray-900">嗨，我是你的 AI 教练</p>
            <p className="mt-0.5 text-xs text-gray-500">懂动作要点，也能按你的条件排计划</p>
          </div>
        </div>

        <ul className="mt-4 space-y-2 text-xs leading-relaxed text-gray-600">
          <li className="flex gap-2">
            <span className="text-brand-500" aria-hidden>·</span>
            问动作：标准要领、发力肌群、常见错误，都能查
          </li>
          <li className="flex gap-2">
            <span className="text-brand-500" aria-hidden>·</span>
            排计划：按水平、目标、器械、每周天数生成
          </li>
          <li className="flex gap-2">
            <span className="text-brand-500" aria-hidden>·</span>
            看照片：上传训练照，帮你找出姿势问题
          </li>
        </ul>

        <div className="mt-5 flex items-center gap-2">
          <Link
            to="/profile"
            className="rounded-full bg-brand-500 px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-brand-600 active:scale-95 motion-reduce:active:scale-100"
          >
            先完善档案
          </Link>
          <span className="text-[11px] text-gray-400">档案越全，计划越准</span>
        </div>
      </div>

      <p className="mt-5 text-center text-[11px] text-gray-400">
        试试下面的快捷提问，或直接说「我想练胸」
      </p>
    </div>
  );
}
