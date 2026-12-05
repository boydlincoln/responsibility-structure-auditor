"""生成应用图标：圆角靛蓝渐变底 + 三个责任节点的连线图形。"""
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
S = 1024

# 渐变背景 + 圆角遮罩
gradient = Image.new("RGBA", (S, S))
gdraw = ImageDraw.Draw(gradient)
for y in range(S):
    t = y / (S - 1)
    r = int(79 + (124 - 79) * t)
    g = int(70 + (109 - 70) * t)
    b = int(229 + (242 - 229) * t)
    gdraw.line([(0, y), (S, y)], fill=(r, g, b, 255))

mask = Image.new("L", (S, S), 0)
mdraw = ImageDraw.Draw(mask)
mdraw.rounded_rectangle([0, 0, S - 1, S - 1], radius=220, fill=255)

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
img.paste(gradient, (0, 0), mask)

draw = ImageDraw.Draw(img)
white = (255, 255, 255, 255)
brand = (79, 70, 229, 255)
line_width = 34

nodes = [(300, 360), (724, 360), (512, 700)]
# 节点之间的连线
draw.line([nodes[0], nodes[1]], fill=white, width=line_width)
draw.line([nodes[0], nodes[2]], fill=white, width=line_width)
draw.line([nodes[1], nodes[2]], fill=white, width=line_width)

for cx, cy in nodes:
    outer = 92
    inner = 40
    draw.ellipse([cx - outer, cy - outer, cx + outer, cy + outer], fill=white)
    draw.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], fill=brand)

png_path = os.path.join(ASSETS, "icon.png")
img.resize((512, 512), Image.LANCZOS).save(png_path, "PNG")
ico_path = os.path.join(ASSETS, "icon.ico")
img.save(ico_path, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("written:", png_path)
print("written:", ico_path)
