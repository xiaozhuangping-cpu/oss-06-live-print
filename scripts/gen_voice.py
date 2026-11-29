#!/usr/bin/env python3
"""生成直播用的甜美语音片段（微软 Edge 神经语音，免费、不用账号）。

用法：
    python3 -m venv .venv-tts && .venv-tts/bin/pip install edge-tts
    .venv-tts/bin/python scripts/gen_voice.py            # 生成全部
    .venv-tts/bin/python scripts/gen_voice.py --voice zh-CN-XiaoxiaoNeural   # 换音色
    .venv-tts/bin/python scripts/gen_voice.py --only welcome,like            # 只生成新加的几组

输出到 public/assets/voice/<key>_<n>.mp3，并写 manifest.json（前端 voice.js 按它加载）。
改台词就改下面的 LINES，重新跑一遍。注意：edge-tts 借用的是 Edge 浏览器的朗读接口，商用授权不明确；
正式商用可以换成有商用授权的 TTS（如豆包语音合成），文件名和 manifest 格式不变，前端不用改。
"""
import argparse
import asyncio
import json
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "assets" / "voice"

# key → 几句可轮换的台词。名字不念（屏幕上已经显示），只说通用的话。
# 只引导点赞 / 评论 / 送礼，不引导关注、分享（平台规范）。
LINES = {
    "gift_small": ["谢谢宝贝的礼物～", "收到啦，比心心～", "哇，谢谢你呀～"],
    "gift_mid": ["谢谢老板，超级感谢～", "哇，好喜欢，谢谢老板～"],
    "gift_big": ["哇～谢谢老板的大礼物，爱你哟！", "天哪，太宠了吧，谢谢老板～"],
    "energy": ["全场助力成功啦，彩灯开起来～"],
    "challenge_start": ["限时挑战开始啦，大家冲呀～"],
    "challenge_ok": ["挑战成功！巨型徽章来咯～"],
    "challenge_fail": ["差一点点，下次一起加油哦～"],
    "new_top": ["新榜一诞生啦～"],
    "milestone": ["恭喜恭喜，纪念款来啦～"],
    "combo": ["连击升级啦，好厉害～"],
    # 暖场：没人时说，只讲「你能得到什么」，不喊「抢榜一 / 冲呀 / 新朋友」这类和空房间对不上的话
    "warm": [
        "点个赞，马上把你的头像打成徽章～",
        "打印机空着呢，点个赞，下一张就是你～",
        "评论金色、粉色或者猫耳，徽章换成你喜欢的样子～",
        "每个点赞的人，都能拿到一张自己的头像徽章哦～",
    ],
    # 互动人声：进场 / 点赞 / 评论 / 关注 / 分享 / 粉丝团都有回应（只道谢，不引导关注分享）
    # 进场是转化最关键的一秒：欢迎里直接带上「点赞就打你的头像」
    "welcome": [
        "欢迎呀，点个赞就给你打头像徽章～",
        "来啦，点一下赞，马上打印你的头像～",
        "欢迎来到打印工坊，点赞就有你的专属徽章～",
    ],
    "like": ["谢谢点赞～", "点赞收到，马上打印～", "爱你哟～", "赞赞收到啦～"],
    "comment666": ["六六六，安排上～", "谢谢夸奖，给你打大张的～"],
    "style": ["好嘞，马上换款～", "收到，这就给你换～"],
    "fansclub": ["欢迎加入粉丝团，专属款安排～", "谢谢加团，爱你哟～"],
    "guanzhu": ["谢谢关注，比心～", "感谢关注，么么哒～"],
    "share": ["谢谢分享，你最好啦～", "感谢分享～"],
    # 只在最近一分钟有真实互动时才喊（main.js 判断），空房间不喊
    "hype": ["打印机火力全开～", "今晚打印机不打烊～", "一张接一张，好热闹呀～"],
}


async def main(voice: str, rate: str, pitch: str, only: set) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    mpath = OUT / "manifest.json"
    manifest = json.loads(mpath.read_text(encoding="utf-8"))["clips"] if only and mpath.exists() else {}
    for key, lines in LINES.items():
        if only and key not in only:
            continue
        manifest[key] = []
        for i, text in enumerate(lines):
            name = f"{key}_{i}.mp3"
            await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(OUT / name))
            manifest[key].append(name)
            print("✓", name, text)
    (OUT / "manifest.json").write_text(json.dumps({"voice": voice, "clips": manifest}, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="zh-CN-XiaoyiNeural", help="活泼卡通女声；温柔一点可用 zh-CN-XiaoxiaoNeural")
    ap.add_argument("--rate", default="+4%")
    ap.add_argument("--pitch", default="+6Hz")
    ap.add_argument("--only", default="", help="只生成这些 key（逗号分隔），其余保留原文件，例如 --only welcome,like")
    a = ap.parse_args()
    asyncio.run(main(a.voice, a.rate, a.pitch, {k for k in a.only.split(",") if k}))
