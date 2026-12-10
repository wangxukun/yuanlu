import { NextRequest, NextResponse } from "next/server";
import { SmsAuthService } from "@/core/auth/sms-auth.service";
import { SendSmsCodeDTO } from "@/core/auth/sms-auth.dto";
import { extractClientIp } from "@/core/utils/ip";

const VALID_SCENES = new Set([
  "REGISTER",
  "LOGIN",
  "CHANGE_PHONE",
  "RESET_PASSWORD",
  "BIND",
]);

export async function POST(request: NextRequest) {
  try {
    const body: SendSmsCodeDTO = await request.json();

    if (!body.phone || !body.scene) {
      return NextResponse.json(
        { success: false, error: "参数不完整" },
        { status: 400 },
      );
    }

    if (!VALID_SCENES.has(body.scene)) {
      return NextResponse.json(
        { success: false, error: "无效的短信场景" },
        { status: 400 },
      );
    }

    const clientIp = extractClientIp((h) => request.headers.get(h));

    const result = await SmsAuthService.sendSmsCode(body, clientIp);

    if (result.success) {
      return NextResponse.json({ success: true });
    } else {
      return NextResponse.json(
        {
          success: false,
          code: result.code,
          error: result.error,
          requireCaptcha: result.requireCaptcha,
        },
        { status: 200 }, // 返回 200，由前端根据 code 判断业务逻辑
      );
    }
  } catch (error) {
    // Do not expose raw infrastructure errors (e.g. Redis/DB internals) to clients.
    console.error("Send SMS Error:", error);
    return NextResponse.json(
      { success: false, error: "发送验证码失败，请稍后重试" },
      { status: 500 },
    );
  }
}
