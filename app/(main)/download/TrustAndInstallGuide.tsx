import Link from "next/link";
import { Check, ChevronDown, Copy } from "lucide-react";
import MiniProgramQr from "../app/MiniProgramQr";

const linkClass =
  "font-medium text-primary-700 dark:text-primary-300 underline underline-offset-2 hover:no-underline";
const headingClass = "text-base font-bold text-ink-900 dark:text-ink-100";

const installQuestions = [
  {
    question: "在微信或 QQ 里点下载没有反应？",
    answer:
      "点右上角「…」，选择「在默认浏览器中打开」或「用浏览器打开」，再点下载按钮。如果菜单里没有这个选项，可复制本页链接，粘贴到手机浏览器中打开。",
  },
  {
    question: "小米、OPPO、vivo 等安卓手机提示「禁止安装未知应用」？",
    answer:
      "先核对下载页地址。决定安装后，可按弹窗进入设置，或在设置中搜索「安装未知应用」。如果手机支持按来源授权，只允许此次打开安装包的浏览器或文件管理器，安装后可在同一处收回权限。不同机型的菜单名称可能略有不同。",
  },
  {
    question: "华为或荣耀手机提示「纯净模式」或限制外部来源？",
    answer:
      "华为部分支持 APK 的机型会显示「已了解风险」「继续安装」等选项，请先读完检测结果。若仅因「增强防护」限制外部来源，你可选择临时关闭该选项，安装后立即重新开启。荣耀机型可在设置中搜索「安装外部来源应用」，为当前浏览器授权。如果系统明确报告有害应用，请停止安装。如果设备不支持 APK，可直接使用网页版或小程序。",
  },
];

type Checksum = {
  version: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
};

export default function TrustAndInstallGuide({
  checksum,
}: {
  checksum?: Checksum;
}) {
  return (
    <section
      id="install-guide"
      aria-label="官网下载与安装说明"
      className="scroll-mt-20 border-t border-ink-100 dark:border-ink-700/60 p-6 sm:p-8 space-y-6 text-sm leading-7 text-ink-700 dark:text-ink-300"
    >
      <div className="space-y-2">
        <h2 className={headingClass}>为什么 Android 版只在官网发布？</h2>
        <p>
          远路播客由我独立开发和维护。目前我以个人身份发布 Android
          版，还没有为它申请软件著作权登记。远路提供音频内容和可选的会员订阅，商店会按开发者主体和内容类别审核材料。部分渠道要求企业营业执照、软件版权证明，特定内容还需行业资质。以我目前的条件，暂未在应用商店上架。
        </p>
        <p>
          我把新版安装包发布在这个页面。遇到播放故障或机型适配问题，修复并测试后，就可以直接提供更新，无需再等商店审核。
        </p>
        <p>
          下载安装免费，查词和 AI 跟读评测每天有免费额度。整集离线下载、AI
          精讲和双语文稿 PDF 导出属于可选的会员功能。{" "}
          <Link href="/auth/subscription-agreement" className={linkClass}>
            查看会员订阅服务协议
          </Link>
        </p>
      </div>

      <div className="space-y-2">
        <h3 className={headingClass}>怎样核对安装包和权限？</h3>
        <p>
          请从 <strong>www.wxkzd.com/download</strong>{" "}
          进入，下载按钮直连远路发布的安装包。官网备案号为滇ICP备2023001663号，App
          备案号为滇ICP备2023001663号-4A。{" "}
          <a
            href="https://beian.miit.gov.cn/"
            className={linkClass}
            target="_blank"
            rel="noopener noreferrer"
          >
            到工信部核对备案
          </a>
        </p>
        <p>
          App
          联网获取节目，离线音频保存在应用自己的目录。后台播放使用媒体服务和通知，跟读录音时才请求麦克风，应用内更新会调用系统安装器。没有开屏广告，也不申请开机自启动。App
          不读取通讯录、短信或定位，更换头像时只读取你在系统选择器中选中的图片。{" "}
          <Link href="/auth/privacy-policy" className={linkClass}>
            隐私政策
          </Link>
        </p>
        <p>
          安装前，你可以用手机自带的安全管家扫描 APK
          。如果检测提示安装包有害，请停止安装。{" "}
          <Link href="/contact" className={linkClass}>
            联系开发者
          </Link>
        </p>
        {checksum && (
          <div className="rounded-2xl border border-ink-100 dark:border-ink-700 bg-ink-50 dark:bg-ink-900/70 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold">
                v{checksum.version} 安装包 SHA-256
              </p>
              <button
                type="button"
                onClick={checksum.onCopy}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 dark:text-primary-300 hover:underline"
              >
                {checksum.copied ? <Check size={14} /> : <Copy size={14} />}
                <span aria-live="polite">
                  {checksum.copied ? "已复制校验值" : "复制校验值"}
                </span>
              </button>
            </div>
            <code className="block select-all break-all rounded-xl bg-white dark:bg-ink-950 border border-ink-200/70 dark:border-ink-700 px-3 py-2 text-xs">
              {checksum.value}
            </code>
            <p className="text-xs leading-relaxed">
              用文件校验工具计算下载文件的
              SHA-256，应与上方数值完全一致。如有差异，请先停止安装。
            </p>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <h3 className={headingClass}>遇到安装提示时怎么办？</h3>
        <div className="divide-y divide-ink-100 dark:divide-ink-700 rounded-2xl border border-ink-100 dark:border-ink-700 px-4">
          {installQuestions.map(({ question, answer }) => (
            <details
              key={question}
              name="android-install-help"
              className="group"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-3 py-3 font-medium text-ink-800 dark:text-ink-100">
                {question}
                <ChevronDown
                  aria-hidden="true"
                  className="w-4 h-4 shrink-0 group-open:rotate-180"
                />
              </summary>
              <p className="pb-4">{answer}</p>
            </details>
          ))}
        </div>
      </div>

      <div className="flex flex-col items-start sm:flex-row sm:items-center gap-4 sm:gap-8 rounded-2xl bg-ink-50 dark:bg-ink-900/70 border border-ink-100 dark:border-ink-700 p-4 sm:p-6">
        <div className="flex-1 space-y-2">
          <h3 className={headingClass}>暂时不想安装，也可以使用远路</h3>
          <p>
            对手机安装权限谨慎一些很自然。你可以选用下面的入口，同一账号的学习记录和会员权益在三端互通。
          </p>
          <p>
            <Link href="/discover" className={linkClass}>
              打开网页版
            </Link>{" "}
            即可收听整集播客。常用时，可在支持的浏览器菜单中选择「添加到主屏幕」。
          </p>
          <p>
            <Link href="/app" className={linkClass}>
              远路播客微信小程序
            </Link>{" "}
            已通过微信审核上线。用微信扫码或搜索「远路播客」，就能练习原声片段、跟读和复习生词。
          </p>
        </div>
        <div className="self-center">
          <MiniProgramQr
            src="/static/images/miniprogram-code.png"
            alt="用微信扫描，打开远路播客小程序"
          />
        </div>
      </div>
    </section>
  );
}
