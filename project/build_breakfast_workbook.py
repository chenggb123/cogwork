# -*- coding: utf-8 -*-
"""生成《早餐店运营工作簿.xlsx》：说明 / 产品与原料配置 / 每日开店检查 / 每日备货与库存 / 周复盘表"""
import sys
sys.path.insert(0, r"C:\Users\cheng\lobsterai\project\.pylibs")
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

OUT = r"C:\Users\cheng\lobsterai\project\早餐店运营工作簿.xlsx"

# ---------- 样式 ----------
HDR_FILL = PatternFill("solid", fgColor="1F4E79")
HDR_FONT = Font(name="微软雅黑", size=10, bold=True, color="FFFFFF")
SEC_FILL = PatternFill("solid", fgColor="D9E1F2")
SEC_FONT = Font(name="微软雅黑", size=10, bold=True, color="1F4E79")
BODY_FONT = Font(name="微软雅黑", size=10)
NOTE_FONT = Font(name="微软雅黑", size=9, color="808080")
TITLE_FONT = Font(name="微软雅黑", size=14, bold=True, color="1F4E79")
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)
RIGHT = Alignment(horizontal="right", vertical="center")
INPUT_FILL = PatternFill("solid", fgColor="FFF7E6")   # 手填区
CALC_FILL = PatternFill("solid", fgColor="E8F4EA")    # 公式区

wb = openpyxl.Workbook()


def style_header(ws, row, cols, height=22):
    ws.row_dimensions[row].height = height
    for c in range(1, cols + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.alignment = CENTER
        cell.border = BORDER


def style_section(ws, row, cols, text):
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=cols)
    cell = ws.cell(row=row, column=1, value=text)
    cell.fill = SEC_FILL
    cell.font = SEC_FONT
    cell.alignment = LEFT
    for c in range(1, cols + 1):
        ws.cell(row=row, column=c).border = BORDER


def set_widths(ws, widths):
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w


def body_cell(ws, r, c, v=None, fill=None, align=LEFT, fmt=None, border=True):
    cell = ws.cell(row=r, column=c)
    if v is not None:
        cell.value = v
    cell.font = BODY_FONT
    cell.alignment = align
    if fill:
        cell.fill = fill
    if fmt:
        cell.number_format = fmt
    if border:
        cell.border = BORDER
    return cell


# ============================================================
# Sheet 1 说明
# ============================================================
ws = wb.active
ws.title = "使用说明"
set_widths(ws, [4, 100])
ws.cell(row=2, column=2, value="早餐店运营工作簿（两人店适用）").font = TITLE_FONT
lines = [
    ("", ""),
    ("本工作簿包含 4 个表：", ""),
    ("① 产品与原料配置", "先把你的菜单和常用原料填进去（示例行可覆盖）。备货表、复盘表的公式都以这里为准。"),
    ("② 每日开店检查", "每天早店打印一份，逐项打钩。建议贴在收银台后墙，5-8 分钟走完。异常项当场写处理办法。"),
    ("③ 每日备货与库存", "每天闭店时花 5 分钟填写：盘点剩余、记录损耗、登记进货。黄色格手填，绿色格自动算。"),
    ("④ 周复盘表", "每周日晚花 20 分钟：把 7 天流水抄进来（或从收款后台导出后填），绿色格自动汇总，"
     "下方回答三个问题：哪里卡、哪里亏、下周改一件事。"),
    ("", ""),
    ("使用节奏建议：", ""),
    ("· 每天开店前：走一遍②检查表；", ""),
    ("· 每天闭店后：填③当日盘点行 + 损耗行；进货当天在③底部登记；", ""),
    ("· 每周日晚：填④，只定 1 个下周改进动作，贪多必失败。", ""),
    ("", ""),
    ("注意：", ""),
    ("· 涉及食品原料的进货，务必索取并留存供货票据；冷鲜、半成品严格按保质期先进先出。", ""),
    ("· 表中示例数据（油条/包子等）仅供演示格式，请替换为你的真实产品。", ""),
]
r = 3
for a, b in lines:
    ws.cell(row=r, column=2, value=(a + ("　" + b if b else ""))).font = (
        Font(name="微软雅黑", size=10, bold=True) if a and not b else BODY_FONT
    )
    ws.cell(row=r, column=2).alignment = LEFT
    r += 1

# ============================================================
# Sheet 2 产品与原料配置
# ============================================================
ws = wb.create_sheet("产品与原料配置")
set_widths(ws, [14, 10, 12, 14, 12, 14, 12, 22])
ws.cell(row=1, column=1, value="产品与原料配置（先填这里，示例可覆盖）").font = TITLE_FONT
ws.row_dimensions[2].height = 6
headers = ["名称", "单位", "类别", "每日基准用量", "安全库存", "补货点(低于即订)", "保质期", "备注"]
for i, h in enumerate(headers, 1):
    ws.cell(row=3, column=i, value=h)
style_header(ws, 3, len(headers))

rows = [
    ["面粉", "kg", "原料", 15, 10, 12, "3个月", "示例"],
    ["猪肉馅", "kg", "原料", 8, 5, 6, "冷藏2天", "示例"],
    ["豆浆原料(豆)", "kg", "原料", 4, 3, 3, "1个月", "示例"],
    ["鸡蛋", "枚", "原料", 120, 60, 80, "冷藏15天", "示例"],
    ["食用油", "L", "原料", 6, 5, 6, "12个月", "示例"],
    ["一次性餐具", "套", "物料", 150, 100, 120, "-", "示例"],
    ["塑料袋", "个", "物料", 200, 150, 180, "-", "示例"],
    ["包子", "个", "成品", 200, "-", "-", "当日", "示例：现包现蒸"],
    ["油条", "根", "成品", 150, "-", "-", "当日", "示例"],
    ["豆浆", "杯", "成品", 100, "-", "-", "当日", "示例"],
]
r = 4
for row in rows:
    for c, v in enumerate(row, 1):
        body_cell(ws, r, c, v, fill=INPUT_FILL,
                  align=RIGHT if c in (4, 5, 6) and isinstance(v, (int, float)) else LEFT)
    r += 1
for extra in range(20):  # 预留空行
    for c in range(1, 9):
        body_cell(ws, r, c, None, fill=INPUT_FILL)
    r += 1
ws.cell(row=r + 1, column=1, value="说明：每日基准用量=最近一周平均每天消耗；补货点低于它就当天订货，别等用完。").font = NOTE_FONT
ws.freeze_panes = "A4"

# ============================================================
# Sheet 3 每日开店检查
# ============================================================
ws = wb.create_sheet("每日开店检查")
set_widths(ws, [10, 26, 44, 10, 20])
ws.cell(row=1, column=1, value="每日开店检查表").font = TITLE_FONT
ws.cell(row=2, column=1, value="日期：＿＿＿＿＿＿＿＿　　检查人：＿＿＿＿＿＿　　（正常打√，异常打×并写处理）").font = BODY_FONT
headers = ["时段", "项目", "标准", "结果(√/×)", "异常处理记录"]
r = 4
for i, h in enumerate(headers, 1):
    ws.cell(row=r, column=i, value=h)
style_header(ws, r, len(headers))

groups = [
    ("开店前 30 分钟", [
        ("开门·通电·照明", "店内灯、招牌灯正常，无跳闸"),
        ("水电气检查", "水阀、燃气阀无泄漏味；电闸无焦味"),
        ("收银开机", "收款码/POS/零钱袋就绪，零钱≥200元"),
        ("晨会分工(2人)", "明确谁站收银、谁做餐，谁补桌"),
    ]),
    ("卫生检查", [
        ("台面·地面", "操作台、收银台无油污；地面无水渍防滑"),
        ("餐具消毒", "昨日餐具已清洗消毒、密闭存放"),
        ("垃圾清运", "垃圾桶清空、换新袋"),
        ("卫生间", "清洁无异味（如有）"),
    ]),
    ("设备预热", [
        ("蒸柜/粥桶", "提前30分钟预热，水位到位"),
        ("豆浆机/煎板", "试运行一次，温度达标"),
        ("冰柜温度", "冷藏≤4℃、冷冻≤-12℃，温度计确认"),
        ("保温展示柜", "通电预热，商品摆放齐全"),
    ]),
    ("备货核对", [
        ("半成品到位", "昨晚/今晨备好的包子、豆浆等数量够预估销量70%"),
        ("原料效期", "冷鲜原料在保质期内，先进先出"),
        ("物料补充", "餐具、塑料袋、纸巾补足至午市用量"),
    ]),
    ("高峰前(6:30-8:30)", [
        ("出餐动线", "取餐口不堵，打包区与收银不冲突"),
        ("补桌巡台", "每15分钟收一次台，保持座位可用"),
        ("现金/账目", "整点核对一次收款金额与订单数"),
    ]),
]
r += 1
for gname, items in groups:
    start = r
    for name, std in items:
        body_cell(ws, r, 2, name)
        body_cell(ws, r, 3, std)
        body_cell(ws, r, 4, None, fill=INPUT_FILL, align=CENTER)
        body_cell(ws, r, 5, None, fill=INPUT_FILL)
        r += 1
    ws.merge_cells(start_row=start, start_column=1, end_row=r - 1, end_column=1)
    cell = ws.cell(row=start, column=1, value=gname)
    cell.font = SEC_FONT
    cell.alignment = CENTER
    cell.fill = SEC_FILL
    for rr in range(start, r):
        ws.cell(row=rr, column=1).border = BORDER

r += 1
style_section(ws, r, 5, "打烊后收尾（当晚离开前核对）")
r += 1
for name, std in [
    ("剩余商品处理", "当日现制商品按规定处理，不过夜售卖"),
    ("断电关气", "关电关气关水，冰柜保持通电"),
    ("现金入账", "当日营业款清点、单独存放"),
    ("填库存表", "在《每日备货与库存》填写今日盘点与损耗"),
]:
    body_cell(ws, r, 1, "")
    body_cell(ws, r, 2, name)
    body_cell(ws, r, 3, std)
    body_cell(ws, r, 4, None, fill=INPUT_FILL, align=CENTER)
    body_cell(ws, r, 5, None, fill=INPUT_FILL)
    r += 1
ws.freeze_panes = "A5"

# ============================================================
# Sheet 4 每日备货与库存
# ============================================================
ws = wb.create_sheet("每日备货与库存")
set_widths(ws, [12, 14, 11, 11, 11, 11, 11, 11, 12, 20])
ws.cell(row=1, column=1, value="每日备货与库存记录（每天闭店 5 分钟）").font = TITLE_FONT

# --- 备货/销售速记区 ---
style_section(ws, 3, 10, "① 当日备货与销售速记（对照『产品与原料配置』的成品行填写）")
headers = ["日期", "产品", "计划制作", "实际销售", "剩余", "售罄时间", "损耗(个)", "满足率", "备注", ""]
r = 4
for i, h in enumerate(headers[:9], 1):
    ws.cell(row=r, column=i, value=h)
style_header(ws, r, 9)
r += 1
first_stock = r
for _ in range(21):  # 3周 × 每日3行 太多；给 21 行按天×产品自由填
    for c in range(1, 10):
        fill = CALC_FILL if c == 8 else INPUT_FILL
        v = None
        if c == 8:
            v = f'=IFERROR(IF(C{r}="","",D{r}/C{r}),"")'
        body_cell(ws, r, c, v, fill=fill,
                  align=CENTER if c in (1, 6, 8) else (RIGHT if c in (3, 4, 5, 7) else LEFT),
                  fmt="0.0%" if c == 8 else None)
    r += 1
last_stock = r - 1

r += 1
# --- 原料盘点区 ---
style_section(ws, r, 10, "② 原料/物料盘点与损耗（每天固定盘点这几样，数量对不上就查原因）")
r += 1
headers2 = ["日期", "原料", "早间库存", "今日进货", "今日领用", "收盘库存", "结存核对", "损耗量", "损耗率", "原因备注"]
for i, h in enumerate(headers2, 1):
    ws.cell(row=r, column=i, value=h)
style_header(ws, r, len(headers2))
r += 1
first_inv = r
for _ in range(28):
    for c in range(1, 11):
        fill = CALC_FILL if c in (7, 9) else INPUT_FILL
        v = None
        if c == 7:
            v = f'=IF(COUNT(C{r}:F{r})=0,"",IF(C{r}+D{r}-E{r}=F{r},"平","差"&TEXT(C{r}+D{r}-E{r}-F{r},"0.##")))'
        if c == 9:
            v = f'=IFERROR(IF(E{r}="","",H{r}/E{r}),"")'
        body_cell(ws, r, c, v, fill=fill,
                  align=CENTER if c in (1, 7, 10) else (RIGHT if c in (3, 4, 5, 6, 8, 9) else LEFT),
                  fmt="0.0%" if c == 9 else None)
    r += 1
last_inv = r - 1

r += 1
# --- 进货登记区 ---
style_section(ws, r, 10, "③ 进货登记（每次进货当天记，票据留存）")
r += 1
headers3 = ["日期", "供应商", "品名", "数量", "单位", "单价(¥)", "金额(¥)", "到货状态", "保质期/批次", "票据是否留存"]
for i, h in enumerate(headers3, 1):
    ws.cell(row=r, column=i, value=h)
style_header(ws, r, len(headers3))
r += 1
first_buy = r
for _ in range(21):
    for c in range(1, 11):
        fill = CALC_FILL if c == 7 else INPUT_FILL
        v = None
        if c == 7:
            v = f'=IF(OR(D{r}="",F{r}=""),"",D{r}*F{r})'
        body_cell(ws, r, c, v, fill=fill,
                  align=CENTER if c in (1, 8, 10) else (RIGHT if c in (4, 6, 7) else LEFT),
                  fmt="¥#,##0.00" if c in (6, 7) else None)
    r += 1
last_buy = r - 1
ws.freeze_panes = "A5"

# ============================================================
# Sheet 5 周复盘表
# ============================================================
ws = wb.create_sheet("周复盘表")
set_widths(ws, [12, 11, 11, 11, 12, 12, 11, 12, 24])
ws.cell(row=1, column=1, value="周复盘表（每周日晚 20 分钟）").font = TITLE_FONT
ws.cell(row=2, column=1, value="周次/日期范围：＿＿＿＿＿＿＿＿　　填写人：＿＿＿＿").font = BODY_FONT

style_section(ws, 4, 9, "① 每日流水（从收款后台抄或导出后填入；绿色格自动算）")
headers = ["日期", "星期", "营业额(¥)", "订单数", "客单价(¥)", "进货支出(¥)", "损耗(¥)", "毛利估算(¥)", "当日一句话备注"]
r = 5
for i, h in enumerate(headers, 1):
    ws.cell(row=r, column=i, value=h)
style_header(ws, r, len(headers))
r += 1
first_day = r
days = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
for i, d in enumerate(days):
    rr = first_day + i
    body_cell(ws, rr, 1, None, fill=INPUT_FILL, align=CENTER, fmt="yyyy-mm-dd")
    body_cell(ws, rr, 2, d, align=CENTER)
    body_cell(ws, rr, 3, None, fill=INPUT_FILL, align=RIGHT, fmt="¥#,##0")
    body_cell(ws, rr, 4, None, fill=INPUT_FILL, align=RIGHT, fmt="#,##0")
    body_cell(ws, rr, 5, f'=IFERROR(IF(OR(C{rr}="",D{rr}=""),"",C{rr}/D{rr}),"")', fill=CALC_FILL, align=RIGHT, fmt="¥#,##0.0")
    body_cell(ws, rr, 6, None, fill=INPUT_FILL, align=RIGHT, fmt="¥#,##0")
    body_cell(ws, rr, 7, None, fill=INPUT_FILL, align=RIGHT, fmt="¥#,##0")
    body_cell(ws, rr, 8, f'=IFERROR(IF(C{rr}="","",C{rr}-F{rr}-G{rr}),"")', fill=CALC_FILL, align=RIGHT, fmt="¥#,##0")
    body_cell(ws, rr, 9, None, fill=INPUT_FILL)
last_day = first_day + 6
sum_row = last_day + 1
body_cell(ws, sum_row, 1, "本周合计", align=CENTER).font = Font(name="微软雅黑", size=10, bold=True)
body_cell(ws, sum_row, 2, "", align=CENTER)
for col, fmt in ((3, "¥#,##0"), (4, "#,##0"), (6, "¥#,##0"), (7, "¥#,##0"), (8, "¥#,##0")):
    L = get_column_letter(col)
    body_cell(ws, sum_row, col, f'=SUM({L}{first_day}:{L}{last_day})', fill=CALC_FILL, align=RIGHT, fmt=fmt)
    ws.cell(row=sum_row, column=col).font = Font(name="微软雅黑", size=10, bold=True)
body_cell(ws, sum_row, 5, f'=IFERROR(C{sum_row}/D{sum_row},"")', fill=CALC_FILL, align=RIGHT, fmt="¥#,##0.0")
ws.cell(row=sum_row, column=5).font = Font(name="微软雅黑", size=10, bold=True)
body_cell(ws, sum_row, 9, "", fill=CALC_FILL)
for c in range(1, 10):
    ws.cell(row=sum_row, column=c).border = Border(left=THIN, right=THIN, top=Side(style="thin"), bottom=Side(style="double"))

r = sum_row + 2
style_section(ws, r, 9, "② 本周关键指标（自动汇总）")
r += 1
metrics = [
    ("周营业额(¥)", f'=C{sum_row}', "¥#,##0"),
    ("周日均营业额(¥)", f'=IFERROR(C{sum_row}/7,"")', "¥#,##0"),
    ("最高单日营业额(¥)", f'=MAX(C{first_day}:C{last_day})', "¥#,##0"),
    ("最低单日营业额(¥)", f'=IFERROR(MIN(C{first_day}:C{last_day}),"")', "¥#,##0"),
    ("周平均客单价(¥)", f'=IFERROR(C{sum_row}/D{sum_row},"")', "¥#,##0.0"),
    ("进货支出占营业额", f'=IFERROR(F{sum_row}/C{sum_row},"")', "0.0%"),
    ("损耗占营业额", f'=IFERROR(G{sum_row}/C{sum_row},"")', "0.0%"),
]
for name, formula, fmt in metrics:
    body_cell(ws, r, 1, name)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=2)
    ws.cell(row=r, column=2).border = BORDER
    body_cell(ws, r, 3, formula, fill=CALC_FILL, align=RIGHT, fmt=fmt)
    r += 1

r += 1
style_section(ws, r, 9, "③ 三个问题（每周只认真回答，改进动作最多定 1 个）")
r += 1
qa = [
    ("哪里卡？", "高峰排队、出餐慢、缺货、人手不够——对照检查表异常记录找规律"),
    ("哪里亏？", "损耗高在哪几样？进货贵在哪一宗？看①②区数字，别凭感觉"),
    ("下周改一件事", "只写 1 个动作 + 怎么算做到（例：油条改为分批炸，收盘损耗从8%降到5%）"),
]
for q, tip in qa:
    body_cell(ws, r, 1, q)
    body_cell(ws, r, 2, tip)
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=9)
    for c in range(2, 10):
        ws.cell(row=r, column=c).border = BORDER
    r += 1
    ws.row_dimensions[r].height = 44
    body_cell(ws, r, 1, "↳")
    body_cell(ws, r, 2, None, fill=INPUT_FILL)
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=9)
    for c in range(2, 10):
        ws.cell(row=r, column=c).border = BORDER
    r += 1

wb.save(OUT)
print("saved", OUT)