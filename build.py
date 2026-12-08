"""把 index.html 与四个 JS 内联成单个可上传的 HTML。

用法：python build.py
输出：standalone.html（唯一需要的文件，可离线双击打开）
"""
import re
import pathlib

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / "index.html"
OUT = ROOT / "standalone.html"

JS_FILES = ["engine3d.js", "chapters3d.js", "demos3d.js", "main.js"]


def main() -> None:
    html = SRC.read_text(encoding="utf-8")

    for name in JS_FILES:
        path = ROOT / name
        code = path.read_text(encoding="utf-8")
        # 内联脚本里若出现 </script> 会提前闭合标签
        code = code.replace("</script>", "<\\/script>")
        pattern = re.compile(
            r'<script src="' + re.escape(name) + r'"></script>'
        )
        replacement = "<script>\n/* ==== " + name + " ==== */\n" + code + "\n</script>"
        html, n = pattern.subn(lambda _m: replacement, html)
        if n != 1:
            raise SystemExit(f"未找到 <script src=\"{name}\"> 注入点（匹配 {n} 次）")

    banner = (
        "<!--\n"
        "  从零做一个射击游戏 · 单文件版\n"
        "  全部渲染 / 物理 / 网络代码均在本文件内，无任何外部依赖。\n"
        "  直接双击打开，或上传到任意静态托管即可。\n"
        "-->\n"
    )
    html = html.replace("<!DOCTYPE html>", "<!DOCTYPE html>\n" + banner, 1)
    OUT.write_text(html, encoding="utf-8")

    size_kb = OUT.stat().st_size / 1024
    print(f"built {OUT.name}  ({size_kb:.1f} KB)")
    print(f"外部引用检查: {len(re.findall(r'src=\"http', html))} 个 http 资源引用")


if __name__ == "__main__":
    main()
