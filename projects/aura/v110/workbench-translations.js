// UI copy only: identifiers, chemical formulae and engineering unit symbols stay unchanged.
const entries = `Column diagnostics · Unvalidated	精馏塔诊断 · 未通过验证
Add catalyst-mass reaction	添加按催化剂质量计速率的反应
New catalyst-mass reaction	新催化剂质量速率反应
Kinetic data source	动力学数据来源
Catalyst inventory	催化剂装量
Catalyst mass	催化剂质量
Catalyst inventory source	催化剂装量来源
Bed void fraction	床层空隙率
Total bed volume	床层总体积
Base-reactant consumption in mol/[kgcat.s]. Declare catalyst-mass normalization and a kinetic source. Concentrations use one homogeneous reaction phase; interphase transport is not included.	基准反应物消耗速率单位为 mol/[kgcat.s]。声明 catalyst-mass 归一化和动力学来源。浓度采用单一均相反应相，不包含相间传递。
Volume is the total bed volume. Enter catalyst mass and void fraction separately; loading is mass / total bed volume.	体积为床层总体积。分别输入催化剂质量和空隙率；装量密度为质量除以床层总体积。
The rate is multiplied by the catalyst mass once. Reaction extent for heat is divided by the absolute base-reactant coefficient.	速率仅乘一次催化剂质量。用于反应热的反应程度除以基准反应物计量系数的绝对值。
Quick start	快速开始
Convergence details	收敛详情
Residual evaluations	残差求值次数
Energy residual / kW · Stage	能量残差 / kW · 塔板
Material residual / mol/s · Stage	物料残差 / mol/s · 塔板
Equilibrium residual / mol/s · Stage	相平衡残差 / mol/s · 塔板
Minimum vapor flow / mol/s · Stage	最小气相流量 / mol/s · 塔板
Close quick start	关闭快速开始
Choose compounds & properties	选择组分和物性
Add feed, equipment & product	添加进料、设备和产品
Connect streams & fill specifications	连接物流并填写规格
Check & run	检查并运行
Inspect results & save a copy	检查结果并保存副本
Property readiness · Action required	物性就绪检查 · 需要补充数据
Property readiness · Review assumptions	物性就绪检查 · 请检查假设
Property readiness · Data available	物性就绪检查 · 数据可用
Compounds	组分
Mixture parameters	混合物参数
Temperature ranges	温度范围
Accuracy	准确性
Data availability is checked here. Experimental accuracy depends on the mixture and operating conditions.	此处检查数据完整性。实验准确性取决于物系和操作条件。
Some parameter ranges are not recorded. Check sources before using this mixture.	部分参数未记录适用范围。使用前请检查数据来源。
Supply complete sourced parameters for every selected pair.	为每个选中的组分对提供完整且有来源的参数。
The calculation failed. Open Checks to locate the issue; a failed solve is not a validated result.	计算失败。打开“检查”定位问题；失败结果未通过验证。
Review balances, then use Project → Export to keep a project copy.	检查衡算，然后使用“项目 → 导出”保存项目副本。
Open Checks; click an issue to locate its equipment or stream.	打开“检查”，点击问题即可定位设备或物流。
Follow the steps or explore freely. Your project saves in this browser.	按步骤操作或自由探索。项目保存在当前浏览器。
Pipe rating	管道评级
Supply a constant-density liquid state and its source. This rating is separate from the flowsheet.	提供恒定密度的液体状态及其来源。该评级独立于主流程。
Liquid density / kg/m³	液体密度 / kg/m³
Dynamic viscosity / Pa·s	动力黏度 / Pa·s
Internal diameter / m	内径 / m
Length / m	长度 / m
Absolute roughness / m	绝对粗糙度 / m
Local loss coefficient	局部阻力系数
Elevation change / m	高程变化 / m
Fluid property source	流体物性来源
Inputs changed. Run to recompute.	输入已改变。请重新运行计算。
Rated locally	已在本机完成评级
Velocity / m/s	流速 / m/s
Reynolds number	雷诺数
Darcy friction factor	达西摩擦因子
Wall pressure loss / Pa	沿程压力损失 / Pa
Local pressure loss / Pa	局部压力损失 / Pa
Elevation pressure change / Pa	高程压力变化 / Pa
Inlet minus outlet pressure / Pa	入口减出口压力 / Pa
Dissipated hydraulic power / W	耗散水力功率 / W
Pressure loss is not a heat duty. Gas, two-phase flow and thermal coupling are not included.	压力损失并不等于热负荷。不包含气体、两相流或传热耦合。
Mixed salts · material flow	混合盐 · 连续物料流
Connected mixed-salt flows are pending validation with this browser build.	此浏览器构建的混合盐连续流程尚待验证。
Qualification point: 298.15 K · 101325 Pa. Wider temperature, pressure and experimental accuracy are unqualified.	验证工况：298.15 K · 101325 Pa。更宽温压范围与实验准确性尚未验证。
Energy: UNAVAILABLE	能量：不可用
Free water / kg/s	自由水 / kg/s
Mass flow / kg/s	质量流量 / kg/s
Charge flow / mol/s	电荷流量 / mol/s
Species and solid phases	物种与固相
Species flow / mol/s	物种流量 / mol/s
Hydrate water / mol/s	结晶水 / mol/s
Element ledger	元素物料账
Element flow / mol/s	元素流量 / mol/s
Inlet streams	入口物流
Outlet ports	出口端口
Energy	能量
Native checks and parameter coverage	原生校验与参数覆盖
Reuse converged profile	复用已收敛塔内状态
NaCl connected flowsheet	NaCl 连续流程图
Connected NaCl flows are pending validation with this browser build.	当前浏览器版本尚未开放 NaCl 连续流程。
Dissolved NaCl / mol/s	溶解 NaCl / mol/s
Halite / mol/s	岩盐晶体 / mol/s
Liquid water / kg/s	液态水 / kg/s
Water vapor / kg/s	水蒸气 / kg/s
Enthalpy flow / W	焓流 / W
Crystallizer	结晶器
Vacuum evaporator	真空蒸发器
Connected NaCl flowsheet	NaCl 连续流程图
Additional experimental comparisons	补充实验对照
Download additional comparison records	下载补充对照记录
Recorded native predictions, with source conditions and failed checks retained. Activity excess enthalpy and actual Lee–Kesler stream enthalpy are separate predictions. These records do not qualify the current browser engine or untested mixtures.	保留原生预测、来源条件及未通过的检查。活度模型过量焓与实际 Lee–Kesler 物流焓分别列出；这些记录不代表当前浏览器引擎或未经检验的混合物已经验证。
Official XML and JSON agree; original paper tables and overlap with historical parameter fitting have not been independently checked. Earlier source-condition conflicts remain excluded.	官方 XML 与 JSON 数据一致；原始论文表格及其与历史参数拟合的重叠情况尚未独立核查。此前存在来源条件冲突的记录仍排除于验收。
Excess molar enthalpy / kJ/mol	过量摩尔焓 / kJ/mol
Declare source temperature range	声明来源温度范围
Optional range from the parameter source; no range is inferred from native records. Results outside a declared range are refused.	可选范围须来自参数来源；不从原生记录推测范围。结果超出声明范围时计算不通过。
Declared NRTL temperature ranges are pending validation with this browser engine.	声明的 NRTL 温度范围尚未经当前浏览器引擎验证。
Add rate-expression reaction	添加速率表达式反应
New rate-expression reaction	新速率表达式反应
Rate definition / JSON	速率定义 / JSON
Structured SI expression: declare concentration aliases, parameter units and a JSON expression tree. Match the phase and temperature range above.	使用结构化 SI 表达式：声明浓度别名、参数单位和 JSON 表达式树，并与上方的相态及温度范围一致。
Rate is base-reactant consumption per reactor volume. Adsorption expressions describe a supplied rate law; multiphase transport and catalyst-mass normalization are not included.	速率以单位反应器体积的基准反应物消耗量计。吸附表达式描述用户提供的速率方程，不包含多相传递或按催化剂质量归一化。
Expression domain errors and temperatures outside the declared data range fail the run.	表达式定义域错误或温度超出声明范围时，计算不通过。
PR interaction overrides	PR 交互参数覆盖
Use a sourced symmetric override	使用有来源的对称参数覆盖
kij · dimensionless	kij · 无量纲
Minimum temperature / K	最低温度 / K
Maximum temperature / K	最高温度 / K
Native source records contain different coefficients. Review the original conditions before selecting a value.	原生来源记录包含不同的系数。选择数值前请检查原始条件。
Symmetric user override; the temperature range is a declaration, not experimental validation.	用户声明的对称覆盖；温度范围来自声明，尚未经实验验证。
Enter one complete source record and its applicable temperature range. This constant replaces both native directions; it does not estimate missing data or define temperature dependence. Apply saves the draft.	请输入一条完整的来源记录及适用温度范围。该常数覆盖原生的两个方向，不估算缺失参数，也不表示温度相关性。点击应用保存草稿。
Explicit PR parameter overrides are pending validation with this browser engine.	显式 PR 参数覆盖尚未经当前浏览器引擎验证。
Property data or range issue	物性数据或适用范围问题
Input validation failed	输入验证未通过
Property calculation failed	物性计算失败
Numerical nonconvergence	数值未收敛
Result verification failed	结果验证未通过
Execution timeout	计算超时
Calculation cancelled	计算已取消
Engine execution failed	计算引擎运行失败
Review the reported compound coverage, parameter sources, conflicts and temperature ranges.	请检查所列组分覆盖、参数来源、冲突及温度范围。
Correct the reported specifications or connections before calculating.	请先修正所列规格或连接，再重新计算。
Inspect the reported pressure, composition and property method. A failed phase calculation does not prove a bad parameter set or an infeasible flowsheet.	请检查所列压力、组成及物性方法。相平衡计算失败并不能证明参数错误或流程不可行。
Inspect the stage residuals, feed enthalpy and product specifications. The root cause is unresolved; no converged result is available.	请检查塔板残差、进料焓及产品规格。根本原因仍未确定，当前没有收敛结果。
Inspect the failed physical and save/reopen checks. Solver completion alone is insufficient.	请检查未通过的物理检查和保存重开检查。求解器结束并不代表结果有效。
Inspect the last equipment and residuals. A time limit does not prove the model is infeasible.	请检查最后计算的设备及残差。超时并不能证明模型不可行。
Run again when ready. Cancellation does not establish convergence or infeasibility.	准备好后可重新运行。取消计算不能证明收敛或不可行。
Inspect the original error and equipment location. This error has no established physical cause.	请检查原始错误及设备位置，当前尚未确定其物理原因。
NaCl vacuum evaporator	NaCl 真空蒸发器
API Settings	API 设置
Account	账户
Close Account	关闭账户
Close API Settings	关闭 API 设置
Email	邮箱
Password	密码
Sign In	登录
Sign in	登录
Sign Out	退出登录
Sign out	退出登录
Create Account	创建账户
Create account	创建账户
Forgot password?	忘记密码？
Send reset link	发送重置链接
Update password	更新密码
Choose a new password.	设置新密码。
Sign in with your email.	使用邮箱登录。
Create an account, then confirm your email.	创建账户后，请确认邮箱。
We will email you a password reset link.	我们将向你发送密码重置链接。
Accounts are not configured on this site.	此网站尚未配置账户服务。
Accounts are not configured correctly on this site.	此网站的账户服务配置有误。
Signed in. Projects are stored locally; cloud sync is not available yet.	已登录。项目保存在本机，暂不支持云端同步。
Signed out.	已退出登录。
Signed out on this device. The server could not be reached.	此设备已退出登录，但暂时无法连接服务器。
Check your email to confirm your account. Open the link in this browser.	请查收确认邮件，并在当前浏览器中打开链接。
If an account exists, a reset link will be emailed. Open it in this browser.	如果账户存在，我们将发送重置链接。请在当前浏览器中打开。
Password updated. You are signed in.	密码已更新，你已登录。
Email or password is incorrect.	邮箱或密码不正确。
Confirm your email before signing in.	请先确认邮箱，再登录。
Email delivery is restricted on this site. The site owner needs to configure SMTP.	此网站的邮件发送受到限制，需要网站管理员配置 SMTP。
Enter a valid email address.	请输入有效的邮箱地址。
Choose a stronger password.	请设置更强的密码。
Too many emails requested. Try again later.	邮件请求过于频繁，请稍后重试。
Too many requests. Try again later.	请求过于频繁，请稍后重试。
This email link has expired. Request a new one.	邮件链接已过期，请重新申请。
Open the email link in the browser that requested it.	请在申请邮件链接的浏览器中打开。
Account service could not be reached. Try again.	无法连接账户服务，请重试。
No valid session was returned. Please sign in again.	未获得有效登录会话，请重新登录。
Your account could not be verified. Please sign in again.	无法验证账户，请重新登录。
Please sign in again.	请重新登录。
Open a password reset link first.	请先打开密码重置链接。
Request a new email link and open it in this browser.	请重新申请邮件链接，并在当前浏览器中打开。
This email link could not be verified. Request a new one.	无法验证邮件链接，请重新申请。
Open the email link in the browser that requested it, or request a new link.	请在申请链接的浏览器中打开，或重新申请链接。
Sign in to your local workspace.	登录本机工作区。
Create an account for this local workspace.	为本机工作区创建账户。
Provider	服务商
Model	模型
API key	API 密钥
Enter your key	输入密钥
Advanced	高级设置
Base URL	API 地址
Model ID	模型标识
Your model ID	输入模型标识
Custom / Local	自定义 / 本地
Custom model…	自定义模型…
Save Settings	保存设置
External AI	外部 AI
Download Skills	下载技能包
API Manifest	API 接口清单
Generate Access	生成访问权限
Revoke	撤销
Agent token	Agent 令牌
Agent Access is enabled.	Agent 访问权限已启用。
No active agent access.	当前没有启用的 Agent 访问权限。
Agent Access revoked.	Agent 访问权限已撤销。
Copy this token to your AI. Generating again replaces it. It expires in 24 hours or on restart.	将令牌提供给你的 AI。重新生成会替换旧令牌；令牌在 24 小时后或服务重启时失效。
Give your AI our skills and model interfaces. Agent Access allows proposals and independent calculations for 24 hours.	为你的 AI 提供技能包和模型接口。Agent 访问权限允许在 24 小时内提交方案并进行独立计算。
Chat goes to your chosen provider. Your key stays in server memory until restart.	聊天请求发送至你选择的服务商。密钥仅保留在服务器内存中，服务重启后清除。
Enter a compatible endpoint and model in Advanced.	请在高级设置中输入兼容的 API 地址和模型。
Changing provider requires its API key.	切换服务商后，需要提供对应的 API 密钥。
Address and default model are selected automatically.	API 地址和默认模型已自动选择。
Key connected · leave blank to keep	密钥已连接 · 留空以保留
Connect a model in API Settings to start chatting.	请先在 API 设置中连接模型，再开始聊天。
Model connected. Start with your process idea.	模型已连接。请描述你的流程设计想法。
Add an API key to connect your model.	添加 API 密钥以连接模型。
Thinking…	正在思考…
Use Design	使用方案
Skip intro	跳过动画
AURA introduction	AURA 开场动画
AURA home	AURA 首页
AURA Simulator	AURA 模拟器
THINK. DESIGN. SIMULATE.	思考 · 设计 · 模拟
What would you	你想设计
like to design?	什么流程？
Start with an idea. Build a process.	从一个想法开始，构建你的流程。
Describe your process	描述你的流程
Describe your process…	描述你想设计的流程…
Send message	发送消息
AI proposals are checked before simulation.	AI 方案将在模拟前接受检查。
Open Simulator	打开模拟器
Symbol size	设备图标大小
Make symbol smaller	缩小此设备
Make symbol larger	放大此设备
Restore original size	恢复原始大小
Drag a corner to resize this symbol	拖动角点缩放此设备
Drag corners to resize	拖动四角调整大小
NiSO₄ · Crystallization	硫酸镍结晶
NiSO₄ · Crystallization ↗	硫酸镍结晶 ↗
Open Simulator ↗	打开模拟器 ↗
Return to chat	返回聊天
Chat ↗	聊天 ↗
PROCESS SIMULATION	流程模拟
Process workspace	流程工作区
DWSIM ENGINE	DWSIM 计算引擎
Project and calculation controls	项目与计算操作
Project	项目
Project template	项目模板
Load template	载入模板
Project library	项目库
Local project library	本机项目库
Run history	计算历史
Run history & comparison	计算历史与对比
Import	导入
Export	导出
Analyze	分析
Electrolytes	电解质
Sensitivity	灵敏度
Design Spec	设计规格
Report	报告
Undo	撤销
Redo	重做
Undo Ctrl+Z	撤销 Ctrl+Z
Redo Ctrl+Shift+Z	重做 Ctrl+Shift+Z
Connecting…	正在连接…
Connection failed	连接失败
Saving…	正在保存…
Saved locally	已保存在本机
Running · Editing locked	正在计算 · 暂停编辑
Check model	检查模型
Cancel run	取消计算
Run flowsheet	运行流程
Run	运行
Model library	模型库
MODEL	模型
Close equipment library	关闭设备库
Compounds & properties	组分与物性
Equipment	设备
Click or drag to add	点击或拖动以添加
Flowsheet objects	流程对象
Steady state	稳态
Canvas v3	画布 v3
Flowsheet workspace	流程工作区
Flowsheet	流程图
PROCESS FLOWSHEET	工艺流程图
Box select	框选
Export flowsheet	导出流程图
Zoom out	缩小
Zoom in	放大
Fit all equipment	显示全部设备
Fit	适应画布
Show or hide stream values	显示或隐藏物流数值
Properties ›	属性 ›
Interactive process flowsheet	交互式工艺流程图
Drag an empty area to select equipment. Shift+drag adds to the selection.	拖动空白区域以框选设备；Shift+拖动可追加选择。
Start with a feed	从进料开始
Drag equipment onto the canvas. Connect an outlet to an inlet.	将设备拖入画布，再连接出口和入口。
Or load a template from the Project menu.	也可以从项目菜单载入模板。
Material stream	物料流
Connection port	连接端口
Scroll to zoom · Drag to pan	滚轮缩放 · 拖动画布平移
Results and model checks	结果与模型检查
Streams	物流
Checks	检查
Balances	衡算
Expand results	展开结果
Collapse results	收起结果
Export report JSON	导出报告 JSON
Not run	尚未计算
Run required after changes	修改后需要重新计算
Completed	已完成
Calculation or validation failed	计算或验证失败
Queued	排队中
Running	正在计算
Starting engine	正在启动引擎
Solving	正在求解
Checking results	正在核对结果
Cancelling	正在取消
Cancelled	已取消
Interrupted	已中断
Run timed out	计算超时
Engine unavailable	计算引擎不可用
Ready	就绪
Incomplete	不完整
Run failed	计算失败
Calculated	已计算
Zero flow	零流量
Project settings	项目设置
PROJECT	项目
SELECTION	已选对象
MATERIAL STREAM	物料流
Close properties	关闭属性面板
Nothing selected	尚未选择对象
Selected Unit	已选择设备
Selected Stream	已选择物流
Shift+drag to select · Arrow keys to move · R to rotate · Ctrl+D to duplicate	Shift+拖动选择 · 方向键移动 · R 旋转 · Ctrl+D 复制
Units are selectable · Pressures are absolute	可选择显示单位 · 压力均为绝对压力
The workspace saves automatically. Save a copy to update the library.	工作区会自动保存。保存副本即可更新项目库。
Saved projects	已保存项目
Project name	项目名称
Save new copy	保存新副本
Update selected	更新所选项目
Open selected	打开所选项目
Close project library	关闭项目库
Saved projects include the flowsheet, specifications and layout. Run again after changing conditions. Undo restores the previous workspace.	已保存项目包括流程图、参数和布局。改变工况后请重新计算；撤销可恢复上一个工作区。
Close run history	关闭计算历史
Reports preserve earlier results. Restoring inputs can be undone. Run again if the physical inputs change.	报告会保留历史结果。恢复输入可以撤销；物理输入改变后请重新计算。
Run records	计算记录
Selected run report	所选计算报告
Download report JSON	下载报告 JSON
Download DWSIM file	下载 DWSIM 文件
Restore inputs	恢复输入
Compare runs	对比计算
Run A	计算 A
Run B	计算 B
View	查看
Comparison type	对比类型
Stream results	物流结果
Input differences	输入差异
Object	对象
Comparison object	对比对象
Engineering report preview	工程报告预览
Download HTML	下载 HTML
Close engineering report	关闭工程报告
Close	关闭
Engineering report	工程报告
The report uses validated results matching the current inputs. Download HTML to print or save as PDF.	报告使用与当前输入一致的已验证结果。下载 HTML 后可打印或保存为 PDF。
Sensitivity analysis	灵敏度分析
Close sensitivity analysis	关闭灵敏度分析
Parameter	参数
Target metric	目标指标
Point values	各计算点数值
For example: 300, 320, 340	例如：300, 320, 340
Start study	开始分析
Cancel study	取消分析
Download CSV	下载 CSV
Design specification	设计规格
Close design specification	关闭设计规格
Lower bound	下限
Upper bound	上限
Target value	目标值
Absolute tolerance	绝对容差
Maximum bisection steps	最大二分迭代次数
Solve	求解
Cancel solve	取消求解
Download solution JSON	下载解 JSON
Apply solution	应用结果
Vary one equipment specification and track one result. Enter values in the shown units. Each point runs independently; failed points retain diagnostics. Closing this window keeps the study running.	改变一个设备参数并跟踪一个结果。按所示单位输入数值。各计算点独立运行，失败点保留诊断信息。关闭窗口不会停止分析。
Adjust one specification within bounds to meet a target. Bisection requires the endpoints to bracket the target. Each run uses an independent copy. Apply a converged result explicitly. Closing this window keeps the task running.	在指定上下限内调整一个参数以达到目标。二分法要求端点结果夹住目标值。每次计算使用独立副本，收敛后可手动应用结果。关闭窗口不会停止任务。
Enter bounds and a target in the shown units. Review or export the solution before applying it.	按所示单位输入上下限和目标。应用前请查看或导出求解结果。
No adjustable specifications or target metrics are available.	没有可调整的参数或目标指标。
Loading design specification options…	正在加载设计规格选项…
The lower bound must be less than the upper bound.	下限必须小于上限。
Wait for the current run before applying the solution.	请等待当前计算结束后，再应用结果。
No parameters are available for a study	没有可用于分析的参数
Each point runs in an independent copy. The current project is preserved.	每个计算点使用独立副本，当前项目保持不变。
Loading study options…	正在加载分析选项…
Enter 1–20 finite values separated by commas or newlines.	请输入 1–20 个有限数值，以逗号或换行分隔。
Electrolyte Activity	电解质活度
Close electrolytes	关闭电解质工具
Given dissolved composition · 25 °C · 1 atm	给定溶解组分 · 25 °C · 1 atm
AURA Davies · dilute solutions	AURA Davies · 稀溶液
AURA NaCl · published correlation	AURA NaCl · 公开关联式
LIQUAC2 · NaCl activity	LIQUAC2 · NaCl 活度
Salt	盐
Salt molality (mol/kg water)	盐的质量摩尔浓度 (mol/kg water)
Calculate	计算
Davies: ionic strength ≤ 0.1 mol/kg. AURA NaCl: 0.001–6.144 mol/kg. LIQUAC2: NaCl 0.01–1 mol/kg. These tools do not predict salt dissolution or crystallization.	Davies：离子强度 ≤ 0.1 mol/kg。AURA NaCl：0.001–6.144 mol/kg。LIQUAC2：NaCl 0.01–1 mol/kg。这些工具不预测盐的溶解或结晶。
Feed	进料
Product	产品
Recycle	循环
Heater / Cooler	加热器 / 冷却器
Mixer	混合器
Splitter	分流器
Flash separator	闪蒸分离器
Three-phase separator	三相分离器
Native parameter sources	原生参数来源
Consistent source records	一致的来源记录
Conflicting source records — choose explicitly	来源记录存在冲突，请明确选择
Reference records; edited coefficients may differ. Numerical agreement does not establish experimental accuracy.	这些是参考记录，已编辑的系数可能不同。数值一致不代表实验准确性。
Liquid 1	液相 1
Liquid 2	液相 2
Liquid phases	液相
Activity coefficient γ	活度系数 γ
Second liquid outlet	第二液相出口
Vapor and two liquid phases at the inlet state. Connect all three outlets. Liquid 1 and Liquid 2 are phase slots; inspect compositions to identify them.	按入口状态分离气相和两个液相。请连接全部三个出口。液相 1 和液相 2 表示相位置，需查看组成来识别。
Pump	泵
Compressor	压缩机
Expander	膨胀机
Conversion reactor	转化率反应器
Valve	阀门
Heat exchanger	换热器
Solids separator	固液分离器
Distillation column	精馏塔
Inlet	入口
Outlet	出口
Inlet 1	入口 1
Inlet 2	入口 2
Outlet 1	出口 1
Outlet 2	出口 2
Vapor	气相
Liquid	液相
Vapor outlet	气相出口
Liquid outlet	液相出口
Hot inlet	热侧入口
Hot outlet	热侧出口
Cold inlet	冷侧入口
Cold outlet	冷侧出口
Slurry	浆料
Fluid	流体
Wet solids	湿固体
Distillate	塔顶产品
Bottoms	塔底产品
Apply changes	应用修改
Delete	删除
Rotate 90° clockwise	顺时针旋转 90°
Copy selected units	复制所选设备
Delete selected units	删除所选设备
Clear selection	取消选择
Align unit centers	对齐设备中心
Left	左对齐
Right	右对齐
Top	顶部对齐
Bottom	底部对齐
Center horizontally	水平居中
Center vertically	垂直居中
Distribute horizontally	水平等距分布
Distribute vertically	垂直等距分布
Unit	设备
Stream	物流
Unit status	设备状态
Tag	位号
Copy unit	复制设备
Rotate 90° clockwise (R)	顺时针旋转 90° (R)
Copy specifications and orientation with a new tag (Ctrl+D)	复制参数和方向，并生成新位号 (Ctrl+D)
Inlet conditions	入口条件
Temperature	温度
Pressure	压力
Absolute pressure	绝对压力
Pressure · Absolute	压力 · 绝对值
Thermal specifications	传热参数
Pump specifications	泵参数
Mode	模式
Outlet temperature	出口温度
Heat duty	热负荷
Pressure drop	压降
Outlet pressure	出口压力
Outlet pressure · Absolute	出口压力 · 绝对值
Pressure increase	压升
Adiabatic efficiency	绝热效率
Isentropic efficiency	等熵效率
Compressor specifications · Adiabatic	压缩机参数 · 绝热
Expander specifications · Adiabatic	膨胀机参数 · 绝热
Valve specifications	阀门参数
Column specifications	精馏塔参数
Stages	级数
Feed stage	进料级
Reflux ratio	回流比
Bottoms flow	塔底流量
Top pressure	塔顶压力
Column pressure drop	塔压降
Iteration limit	迭代次数上限
Heat exchanger specifications	换热器参数
Hot outlet temperature	热侧出口温度
Heat duty · Hot → Cold	热负荷 · 热侧 → 冷侧
Hot pressure drop	热侧压降
Cold pressure drop	冷侧压降
Single conversion reaction · Isothermal gas phase	单一转化反应 · 等温气相
Base reactant conversion	基准反应物转化率
Solid recovery to wet solids	湿固体出口的固体回收率
Liquid recovery to fluid outlet	流体出口的液体回收率
Splitter specifications	分流器参数
Outlet 1 fraction	出口 1 分率
Recycle initial estimate	循环初始估计
Initial temperature	初始温度
Initial pressure · Absolute	初始压力 · 绝对值
Convergence · SI units	收敛条件 · SI 单位
Maximum iterations	最大迭代次数
Temperature tolerance	温度容差
Pressure tolerance	压力容差
Mass flow tolerance	质量流量容差
Specifications	参数
Connections	连接
Stage results	各级结果
Results	结果
Diagnostics and sources	诊断与来源
Specification source	参数来源
Composition	组成
Compound	组分
Mass fraction	质量分数
Mole fraction	摩尔分数
Feed flow	进料流量
Flow basis	流量基准
Mass flow	质量流量
Molar flow	摩尔流量
Feed flow unit	进料流量单位
Feed composition	进料组成
Composition basis	组成基准
Base reactant	基准反应物
Reaction equation	反应方程式
Compounds and thermodynamics	组分与热力学
Search name or formula	搜索名称或分子式
General compounds · Peng–Robinson	通用组分 · Peng–Robinson
Liquid mixtures · NRTL	液体混合物 · NRTL
Three-phase separation currently requires NRTL with explicit mixture parameters.	三相分离目前需要 NRTL 和明确的混合物参数。
NRTL parameters	NRTL 参数
Parameter source	参数来源
Search compounds	搜索组分
Project and parameters	项目与参数
Property parameter source	物性参数来源
Display units	显示单位
Power / Heat duty	功率 / 热负荷
Modeling tips	建模提示
Loop located	已定位循环
Select a downstream inlet · Esc to cancel	请选择下游入口 · Esc 取消
Flow must be greater than zero.	流量必须大于零。
Enter a fraction for every compound.	请为每个组分输入分数。
Sum is 1	总和为 1
Adjust the sum to 1; values are not normalized	请将总和调整为 1；数值不会自动归一化
Stream table composition basis	物流表组成基准
Export streams CSV	导出物流 CSV
Type	类型
Status	状态
Total molar flow	总摩尔流量
Vapor mole fraction	气相摩尔分率
Specific enthalpy	比焓
Shaft power	轴功率
Stage	级
Metric	指标
Value	数值
Quantity	物理量
In	输入
Out	输出
Residual	残差
Mass residual	质量残差
Energy residual	能量残差
Net external heat	外部净热量
Net work input	净输入功
Total mass	总质量
Process energy	流程能量
Feed enthalpy flow	进料焓流
Product enthalpy flow	产品焓流
External heat (positive into process)	外部热量（流入流程为正）
Net work input (consumption minus production)	净输入功（消耗减去产生）
Boundary streams	边界物流
Boundary	边界
Sensible enthalpy flow	显焓流
Total enthalpy flow	总焓流
Component flows	组分流量
Difference	差值
Heat and work	热量与功
Internal heat exchange	内部换热
Run the current flowsheet to view mass and energy balances.	运行当前流程后，可查看质量和能量衡算。
Loading boundary balances…	正在加载边界衡算…
Connect units to list streams here. Run to see temperature, pressure and flow.	连接设备后，此处将显示物流。运行后可查看温度、压力和流量。
Changes the table and CSV only; feed specifications use mass fractions	只影响表格和 CSV；进料参数使用质量分数
Drag a selected unit to move the group. Shift+click to adjust the selection. Copy includes internal streams.	拖动所选设备可移动整个组。Shift+点击可调整选择；复制时包括内部物流。
Arrow keys move by 20; Shift+arrow moves by 100. Distribution requires at least three units.	方向键每次移动 20，Shift+方向键移动 100。等距分布至少需要三台设备。
Material stream · Drag the green handles to adjust its route	物料流 · 拖动绿色控制点可调整路径
This boundary stream has zero mass flow and no phase properties. The calculation may still be valid.	此边界物流的质量流量为零，没有相态物性；计算仍可能有效。
Positive heats; negative cools. The engine calculates the outlet temperature.	正值表示加热，负值表示冷却；引擎计算出口温度。
The engine calculates the heat duty.	引擎计算热负荷。
Liquid pressure increase. Specify all inputs and an outlet pressure above the inlet. The engine calculates outlet temperature and shaft power.	用于液体升压。请指定全部参数，出口压力应高于入口压力；引擎计算出口温度和轴功率。
Isenthalpic throttling. Outlet pressure must be below inlet pressure. The engine calculates outlet temperature and phase state.	等焓节流。出口压力必须低于入口压力；引擎计算出口温度和相态。
NRTL · total condenser · bubble-point solver. Stage 1 is the condenser; the last stage is the reboiler.	NRTL · 全凝器 · 泡点求解器。第 1 级为冷凝器，最后一级为再沸器。
The engine calculates heat duty and cold outlet temperature.	引擎计算热负荷和冷侧出口温度。
Separate hot and cold channels without mixing or ambient heat loss. Specify heat duty or hot outlet temperature; the engine calculates the remaining thermal conditions.	冷热流道互不混合，忽略向环境散热。指定热负荷或热侧出口温度，引擎计算其余热力条件。
The base reactant defines the specified conversion. Insufficient co-reactants fail validation. Conversion is an input, not a kinetic or equilibrium prediction.	转化率以基准反应物定义。其他反应物不足时验证失败。转化率是输入参数，不是动力学或平衡预测。
Requires Peng–Robinson. Temperature stays at the inlet value; the engine calculates heat duty. Connect all ports. Older projects without a reaction use the overall methane steam reaction.	需要 Peng–Robinson 物性方法。温度保持入口值，引擎计算热负荷。请连接全部端口；未定义反应的旧项目使用甲烷蒸汽总反应。
Pre-existing suspended calcite particles only. The wet solids outlet also contains retained liquid. No dissolution or precipitation equilibrium.	仅处理已存在的悬浮方解石颗粒。湿固体出口也包含残留液体；不计算溶解或沉淀平衡。
Outlet 2 receives the remaining fraction. Both outlets retain the inlet composition and state. Either outlet may receive all flow.	出口 2 接收剩余流量。两个出口保持入口组成和状态；全部流量可以分配至任一出口。
Initial estimates start the iteration. The complete flowsheet determines the final recycle conditions.	初始估计用于启动迭代，最终循环条件由整个流程决定。
Connect both inlets. Outlet pressure is the lower inlet pressure; mixed temperature follows the enthalpy balance.	请连接两个入口。出口压力取较低的入口压力；混合温度由焓衡算决定。
Vapor–liquid separation at the inlet state. Set temperature or heat duty upstream and connect both outlets.	按入口状态进行气液分离。请在上游设定温度或热负荷，并连接两个出口。
The upstream flowsheet determines product conditions. Connect the inlet and run.	产品条件由上游流程决定。连接入口后运行即可。
Flow and composition bases are independent. Switching bases preserves the physical inputs. Changing composition preserves the specified flow in its current basis.	流量和组成基准相互独立。切换基准不会改变物理输入；改变组成时，保留当前基准下的指定流量。
Molar conversion requires fractions between 0 and 1, summing to 1. Correct the composition first; your draft inputs are retained.	摩尔换算要求各分数介于 0 和 1 之间，且总和为 1。请先修正组成；草稿输入会保留。
The saved composition is incomplete, so mass basis is shown. Complete the composition to switch to molar basis.	已保存的组成不完整，因此显示质量基准。补全组成后可切换至摩尔基准。
Display units do not change specifications. Project data is stored in SI units.	显示单位不会改变参数。项目数据使用 SI 单位保存。
Connect an outlet to a downstream inlet, one stream per port. Each loop requires a recycle unit. Conversion reactors accept gas-phase stoichiometry, a base reactant and specified conversion.	将出口连接至下游入口，每个端口只连接一条物流。每个循环需要一个循环单元。转化率反应器使用气相化学计量、基准反应物和指定转化率。
Stoichiometric coefficients: negative for reactants, positive for products, zero for inactive compounds. Values are saved as entered.	化学计量系数：反应物为负，产品为正，不参与反应的组分为零。数值按输入原样保存。
Reaction specification has not passed prechecks	反应参数尚未通过预检查
Element balance passed. Reaction phase and available reactants are checked during the run.	元素衡算已通过。计算时将检查反应相态和可用反应物。
Feeds and products define the process boundary. Internal recycle is counted once. Residuals are inputs minus outputs; energy includes external heat and net work.	进料和产品定义流程边界。内部循环仅计一次。残差为输入减去输出；能量包括外部热量和净功。
Reactive process: sensible enthalpy plus standard formation enthalpy.	反应流程：显焓加标准生成焓。
Nonreactive process: stream sensible enthalpy reference.	非反应流程：使用物流显焓基准。
Reactions change component flows. Component differences describe conversion; mass and element residuals check conservation.	反应会改变组分流量。组分差值描述转化，质量与元素残差用于检查守恒。
These tables show values and data availability. Use the calculation report for solver and conservation checks.	这些表格显示数值和数据是否可用。求解器状态和守恒检查请查看计算报告。
Blank project · Water	空白项目 · 水
Blank hydrocarbon project	空白烃类项目
Water heating	水加热
Water thermal train · 10 blocks	水传热流程 · 10 个单元
Calcite slurry separation	方解石浆料分离
Water / ethanol distillation	水 / 乙醇精馏
Methanol distillation train	甲醇精馏流程
Methanol distillation recycle	甲醇精馏循环流程
Water / ethanol separation	水 / 乙醇分离
Pump · Heat · Flash	泵 · 加热 · 闪蒸
Pump · Heat · Valve · Flash	泵 · 加热 · 阀门 · 闪蒸
Two-stream heat exchange	双物流换热
Water stream split	水物流分流
Water recycle · Validated case	水循环 · 已验证案例
Methane compression · Validated case	甲烷压缩 · 已验证案例
Methane expansion · Validated case	甲烷膨胀 · 已验证案例
Hydrocarbon valve · Vapor case	烃类阀门 · 气相案例
Hydrocarbon valve · Two-phase case at 230 K	烃类阀门 · 230 K 两相案例
Methane conversion · Validated case	甲烷转化 · 已验证案例
Hydrocarbon flash	烃类闪蒸
Hydrocarbon train	烃类流程
Hydrocarbon train · 10 blocks	烃类流程 · 10 个单元
No records available.	没有可用记录。
Current run	当前计算
Input	输入
Output	输出
Actual	实际值
Target	目标值
Tolerance	容差
Source	来源
Field	字段
Input value	输入值
Pending	待完成
Available	可用
Failed	失败
Validated	已验证
Not calculated	尚未计算
Point	计算点
Error	错误
Converged	已收敛
Unvalidated	未验证
Value A	数值 A
Value B	数值 B
Change	变化
Check status	检查状态
Run ID	计算 ID
Started	开始时间
Finished	结束时间
Runtime startup / s	运行时启动 / s
Calculation, save & reopen / s	计算、保存和重开 / s
Total / s	总耗时 / s
Native reopen	原生文件重开
Physical fingerprint	物理输入指纹
Engine	计算引擎
Project revision	项目版本
Input fingerprint	输入指纹
Migration pending	尚待迁移
Browser migration pending	浏览器迁移待完成
Successive substitution	逐次代入
Successive substitution · No acceleration	逐次代入 · 无加速
Adiabatic compression	绝热压缩
Adiabatic expansion	绝热膨胀
Fixed conversion	指定转化率
Validated reference cases	已验证参考案例
Validated reference conditions	已验证参考工况
Run on this computer in a browser Worker	使用当前电脑的浏览器 Worker 计算
Run the DWSIM steady-state simulation	运行 DWSIM 稳态模拟
Resolve model issues before running	请先解决模型问题，再运行
Methane / ethane / propane · Peng–Robinson	甲烷 / 乙烷 / 丙烷 · Peng–Robinson
All units share project compounds and thermodynamics. Water and water/ethanol profiles use fixed compounds. Select Peng–Robinson compounds below.	所有设备共用项目组分和热力学方法。水与水/乙醇配置使用固定组分；可在下方选择 Peng–Robinson 组分。
Apply thermodynamics	应用物性设置
Run to view the parameters used.	运行后可查看实际使用的参数。
Browser beta: local Peng–Robinson calculations for methane, ethane and propane. No native DWSIM solver or file reopening.	浏览器预览：在本机使用 Peng–Robinson 计算甲烷、乙烷和丙烷。此模式不使用原生 DWSIM 求解器，也不验证原生文件重开。
Reference cases passed balances, phase checks and native file reopening. Predictive accuracy with default binary parameters has not been verified against experimental data.	参考案例已通过衡算、相态检查和原生文件重开。默认二元参数的预测精度尚未通过实验数据验证。
Existing units and streams are retained. Feed fractions are retained for matching compounds; new compounds start at zero. Review fractions after removing compounds.	保留已有设备和物流。相同组分的进料分数会保留，新组分初值为零。删除组分后，请检查各分数。
Select at least one compound.	请至少选择一个组分。
No matching compounds.	没有匹配的组分。
Thermodynamics updated. Review all feed compositions.	物性设置已更新，请检查全部进料组成。
Binary parameters used	实际使用的二元参数
Successive substitution without acceleration. Reference cases converged in 22 and 55 iterations and passed native file reopening. Every loop must pass through a recycle unit.	使用无加速的逐次代入法。参考案例分别在 22 和 55 次迭代后收敛，并通过原生文件重开。每个循环都必须经过循环单元。
Reference cases verified for pressure, efficiency, energy balance and native file reopening. Liquid inlets and invalid pressure directions fail validation.	参考案例已验证压力、效率、能量衡算和原生文件重开。液相入口或错误的压力方向无法通过验证。
Gas compression. Outlet pressure must be above inlet pressure. The engine calculates outlet temperature and shaft power. Positive power represents power consumption.	用于气体压缩。出口压力必须高于入口压力。引擎计算出口温度和轴功率；正功率表示耗功。
Gas expansion. Outlet pressure must be below inlet pressure. The engine calculates outlet temperature and shaft power. Positive power represents power generation.	用于气体膨胀。出口压力必须低于入口压力。引擎计算出口温度和轴功率；正功率表示产功。
Not connected	未连接
Engine reaction readback	引擎反应回读
Base reactant readback	基准反应物回读
Specified base conversion	指定基准转化率
Actual base conversion	实际基准转化率
Outlet 2 fraction	出口 2 分率
Solid recovery	固体回收率
Liquid recovery	液体回收率
Iterations	迭代次数
All checks for the current run passed.	当前计算的全部检查已通过。
Run cancelled. No validated results were published.	计算已取消，没有发布已验证的结果。
Run the simulation to view diagnostics.	运行模拟后可查看诊断信息。
This stream has zero flow; composition is undefined.	此物流的流量为零，组成未定义。
Results will appear here when the run finishes.	计算完成后，此处将显示结果。
Run the flowsheet to view stream results. Rerun after changing physical specifications.	运行流程后可查看物流结果。修改物理参数后请重新计算。
Convergence	收敛
Not converged	未收敛
Not recorded	未记录
Iterations taken	已用迭代次数
Iteration count	迭代计数
Method	方法
Temperature residual	温度残差
Pressure residual	压力残差
Mass flow residual	质量流量残差
The highlighted loop requires a recycle unit. Highlighting does not modify the project or selection.	高亮循环需要一个循环单元。高亮不会修改项目或所选对象。
Recycle diagnostics · Unvalidated	循环诊断 · 未验证
Local guide, not AI. Full model migration is still in progress.	本地指南，不是 AI。完整模型迁移仍在进行中。
Calculate locally. Ask the local guide about supported models.	在本机计算。可以向本地指南询问已支持的模型。
Ask about supported models, templates or saving projects…	询问已支持的模型、模板或项目保存方法…
View migration scope	查看迁移范围
Local guide (not AI): Your project stays in this browser. Use Project → Export to keep a JSON copy, and Project → Import to open it again. This static preview does not synchronize projects across devices.	本地指南（不是 AI）：项目保存在当前浏览器。使用“项目 → 导出”保存 JSON 副本，使用“项目 → 导入”重新打开。此静态预览不支持跨设备同步项目。
Local guide (not AI): Choose a supported template below. This guide answers fixed questions about capabilities and project storage; it does not design a new chemical process.	本地指南（不是 AI）：请选择下方支持的模板。此指南回答有关功能和项目存储的固定问题，不会设计新的化工流程。
AI API connections are pending migration in lunaV0.1. No keys are collected and no model requests are sent. Public engineering skills are available below.	lunaV0.1 的 AI API 连接功能尚待迁移。目前不收集密钥，也不发送模型请求。下方可下载公开的工程技能包。`;

export const chineseUi = Object.fromEntries(entries.split('\n').map(line => line.split('\t')));
for (const name of ['Feed', 'Product', 'Recycle', 'Mixer', 'Splitter', 'Pump', 'Compressor', 'Expander', 'Valve', 'Heat exchanger', 'Solids separator', 'Conversion reactor']) chineseUi[name.toUpperCase()] = chineseUi[name];
Object.assign(chineseUi, { HEATER: '加热器', SEPARATOR: '分离器', DISTILLATION: '精馏塔' });
Object.assign(chineseUi, {
  'Measured mixture comparisons': '混合物实测数据对照',
  'Stored native NRTL results, not the current flowsheet or browser engine. Raw pressure conflicts require original-table review; these errors do not certify accuracy.': '这里是已记录的原生 NRTL 结果，不是当前流程或浏览器引擎的计算。原始压力条件存在冲突，需要核对论文表格；这些误差不能证明模型精度。',
  'Bubble temperature': '泡点温度',
  'Methanol vapor mole fraction': '蒸气中甲醇摩尔分数',
  'Liquid density': '液相密度',
  'Measured points': '实测点数',
  'Mean absolute error': '平均绝对误差',
  'Maximum absolute error': '最大绝对误差',
  'Condition conflicts': '条件冲突',
  'Project target': '项目误差目标',
  'Predictive mixture reference comparisons': '预测型混合物实验对照',
  'Stored native NRTL and Original UNIFAC predictions at 101.3 kPa. Point targets do not qualify the current browser engine. Failed phase-equilibrium points are retained and excluded from acceptance.': '这里是 101.3 kPa 下已记录的原生 NRTL 和 Original UNIFAC 预测。逐点误差目标不能认证当前浏览器引擎。保留相平衡检查失败的点，并将其排除在验收之外。',
  'NIST ThermoML measurement records': 'NIST ThermoML 实验记录',
  'Download predictive comparison records': '下载预测型物性对照记录',
  'Physical exclusions': '物理检查排除数',
  'Bubble temperature / K': '泡点温度 / K',
  'Vapor mole fraction / mol/mol': '汽相摩尔分数 / mol/mol',
  'Parameter source': '参数来源',
  'Reverse kij': '反向 kij',
  'Directional native coefficients differ. This pair requires a reviewed correlation; parameter completeness is not established.': '原生正向与反向系数不一致。此物质对需要审查相关式，尚不能确立参数完整性。',
  'Temperature validity': '温度适用范围',
  'No fitted pair record. This calculation uses the native zero interaction assumption.': '没有拟合的二元参数记录。计算使用原生零交互参数假设。',
  'Multiple native coefficients exist. The engine uses its first selected record; review the original conditions.': '存在多个原生系数。引擎使用最先选定的记录；请审查原始适用条件。',
  'Native PR lookup. Missing pairs use zero kij; zero is an assumption, not a fitted record. Source conflicts and unknown temperature validity remain visible. This inspection does not certify mixture accuracy.': '原生 PR 参数查询。缺失的物质对使用零 kij；零是假设而不是拟合数据。保留来源冲突和未知温度适用范围，不据此认证混合物精度。',
  'Within project target': '达到项目误差目标',
  'Outside project target': '未达到项目误差目标',
  'Reference formula only': '仅参考公式对照',
  'Condition conflict': '实验条件冲突',
  'Physical check failed': '物理残差检查失败',
  'No project target': '尚未设定误差目标',
  'No prediction': '没有计算结果',
  'Stored native .NET results, not the current flowsheet or browser engine. Project error targets screen individual points; these comparisons do not establish experimental accuracy.': '这里是已记录的原生 .NET 结果，不是当前流程或浏览器引擎的计算结果。项目误差目标逐点筛查；这些对照不能确立整体实验准确性。',
  'Project targets: bubble temperature 1 K; vapor mole fraction 0.02; density 1%; vaporization enthalpy 5%. Conflicted conditions and physical failures are excluded.': '项目误差目标：泡点温度 1 K；汽相摩尔分数 0.02；密度 1%；汽化焓 5%。条件冲突和物理检查失败的点不参与验收。',
  'NIST ThermoML measurement records': 'NIST ThermoML 测量记录',
  'Download comparison records': '下载对照记录',
  'Native property reference comparisons': '原生物性参考对照',
  'Stored native .NET results, not the current flowsheet or browser engine. No accuracy threshold was specified; these comparisons do not establish experimental accuracy.': '这里是已记录的原生 .NET 结果，不是当前流程或浏览器引擎的计算结果。尚未指定精度验收阈值；这些对照不能确立实验准确性。',
  'NIST compilation of calorimetric measurements; original tables were not independently checked. Alcohol predictions use native vapor pressure plus Peng–Robinson phase enthalpies, not a fugacity-based saturation calculation.': '参考值为 NIST 汇编的量热实测数据，未独立核对原始论文表格。醇类预测采用原生蒸气压关联式与 Peng–Robinson 两相焓，不是通过逸度相等求解饱和状态。',
  'IAPWS-IF97 reference-formulation values, not measured data. Predictions use native SteamTables; agreement with the same formulation is not experimental validation.': '参考值来自 IAPWS-IF97 公式，不是实测数据。预测采用原生 SteamTables；与同一公式吻合不代表通过实验验证。',
  'NIST source and measurement records': 'NIST 来源与测量记录',
  'IAPWS-IF97 source and verification tables': 'IAPWS-IF97 来源与校验表',
  'Enthalpy of vaporization': '汽化焓',
  'Density': '密度',
  'Saturation pressure': '饱和蒸气压',
  'Isobaric enthalpy difference': '等压焓差',
  'Vapor–liquid coexistence': '气液共存',
  'Liquid and vapor at native vapor pressure': '原生蒸气压下的液相与气相',
  'Property / Unit': '物性 / 单位',
  'Native prediction': '原生预测值',
  'Reference': '参考值',
  'Relative error / %': '相对误差 / %'
});
Object.assign(chineseUi, {
  'Plug-flow reactor': '管式反应器',
  'Plug-flow reactor specifications': '管式反应器规格',
  'Kinetic reactions and sets': '动力学反应与反应集',
  'Edit kinetic reactions and sets': '编辑动力学反应与反应集',
  'Kinetic reactions and sets saved': '动力学反应与反应集已保存',
  'Reaction set': '反应集',
  'Select a reaction set': '选择反应集',
  'Reactor volume': '反应器体积',
  'Vapor residence time': '气相停留时间',
  'Reaction phase': '反应相态',
  'Thermal mode': '热力模式',
  'Isothermal · inlet temperature': '等温 · 采用入口温度',
  'Adiabatic': '绝热',
  'Imposed outlet temperature': '指定出口温度',
  'Axial volume step fraction': '轴向分段体积分数',
  'ODE solver': '常微分方程求解器',
  'Native default': '原生默认求解器',
  'AURA RK45 · non-stiff': 'AURA RK45 · 非刚性方程',
  'Vapor-phase kinetics. The axial volume fraction controls reactor segments, not the adaptive ODE time step.': '气相动力学。轴向体积分数控制反应器分段，不是自适应常微分方程积分步长。',
  'Isothermal operation uses the inlet temperature. Imposed outlet temperature defines a segment temperature profile, not a heat-transfer model.': '等温采用入口温度。指定出口温度模式按分段施加温度分布，不代表传热模型。',
  'Vapor-phase power-law kinetics. Rate is base-reactant consumption in mol/(m³·s); concentration is mol/m³. Enter kinetic data from a source appropriate to your reaction.': '气相幂律动力学。速率为基准反应物消耗速率，单位 mol/(m³·s)；浓度单位 mol/m³。请输入适用于目标反应的有来源动力学数据。',
  'Power-law kinetics. Rate is base-reactant consumption in mol/(m³·s); concentration is mol/m³. Enter kinetic data from a source appropriate to your reaction.': '幂律动力学。速率为基准反应物消耗速率，单位 mol/(m³·s)；浓度单位 mol/m³。请输入适用于目标反应的有来源动力学数据。',
  'Arrhenius pre-exponential factor A': 'Arrhenius 指前因子 A',
  'Activation energy / J/mol': '活化能 / J/mol',
  'A units: (mol/m³)^(1 − sum of reaction orders)/s. k = A exp(−E / RT), with E in J/mol.': 'A 的单位为 (mol/m³)^(1 − 总反应级数)/s；k = A exp(−E / RT)，E 使用 J/mol。',
  'New kinetic reaction': '新动力学反应',
  'Reaction name': '反应名称',
  'Stoichiometry and base reactant': '化学计量与基准反应物',
  'Forward reaction orders and Arrhenius data': '正向反应级数与 Arrhenius 数据',
  'Reverse reaction orders and Arrhenius data': '逆向反应级数与 Arrhenius 数据',
  'Enable reverse reaction': '启用逆向反应',
  'Minimum kinetic temperature / K': '动力学适用最低温度 / K',
  'Maximum kinetic temperature / K': '动力学适用最高温度 / K',
  'Outside this temperature range, the native kinetic model sets the reaction rate to zero.': '超出此温度区间时，原生动力学模型将反应速率设为零。',
  'Delete reaction': '删除反应',
  'New reaction set': '新反应集',
  'Reaction set name': '反应集名称',
  'Delete reaction set': '删除反应集',
  'Reassign reactors before deleting their reaction set.': '请先为使用此反应集的反应器重新指定反应集，然后删除。',
  'Add a kinetic reaction before selecting set members.': '请先添加动力学反应，再选择反应集成员。',
  'Add kinetic reaction': '添加动力学反应',
  'Add reaction set': '添加反应集',
  'Apply reactions and sets': '应用反应与反应集',
  'Stirred-tank reactor': '搅拌釜反应器',
  'Stirred-tank reactor specifications': '搅拌釜反应器规格',
  'Single mixed vapor outlet. Isothermal operation uses inlet temperature; set it through the feed or an upstream heater.': '单一混合气相出口。等温运行采用入口温度，请通过进料或上游加热器设定。',
  'Single mixed outlet. Isothermal operation uses inlet temperature; adiabatic operation calculates outlet temperature.': '单一混合出口。等温运行采用入口温度；绝热运行计算出口温度。',
  'Fusion temperature is missing. Solid equilibrium is unavailable; some native pressure–enthalpy calculations may fail.': '缺少熔点数据，固相平衡不可用，部分原生压力–焓计算可能失败。',
  'Reactions and sets': '反应与反应集',
  'Reactions and sets saved': '反应与反应集已保存',
  'Edit reactions and sets': '编辑反应与反应集',
  'Equilibrium reactor': '平衡反应器',
  'Gibbs reactor': 'Gibbs 反应器',
  'Equilibrium reactor specifications': '平衡反应器规格',
  'Gibbs reactor specifications': 'Gibbs 反应器规格',
  'Reactive compounds': '参与反应的组分',
  'Selected compounds participate in Gibbs energy minimization. Unselected compounds remain inert. Formation data and element balances are checked during the run.': '选定组分参与 Gibbs 能最小化，未选组分保持惰性。计算时检查生成物性数据和元素守恒。',
  'Vapor-phase equilibrium with Peng–Robinson. Connect both phase outlets. Equilibrium predicts the final state, not reaction rates or reactor size.': '使用 Peng–Robinson 计算气相平衡。请连接两个相出口。平衡预测最终状态，不计算反应速率或反应器尺寸。',
  'Liquid (single phase)': '液相（单一相）',
  'Liquid extraction': '液液萃取',
  'Stage initial estimates': '塔板初始估计',
  'Stage initial estimates JSON': '塔板初始估计 JSON',
  'Enter valid stage initial estimates JSON.': '请输入有效的塔板初始估计 JSON。',
  'Use temperatureK, phase1MolarFlowMolPerS, phase2MolarFlowMolPerS, phase1Composition and phase2Composition arrays. Composition columns follow the project compound order. These are initial guesses; actual phase equilibrium is checked after solving.': '填写 temperatureK、phase1MolarFlowMolPerS、phase2MolarFlowMolPerS、phase1Composition 和 phase2Composition 数组。组成按项目组分的顺序排列。这些仅作为初始估计，求解后仍需检查实际相平衡。',
  'Reaction data consistency': '反应数据一致性',
  'Vapor uses Peng–Robinson; homogeneous liquid uses Peng–Robinson or complete sourced NRTL pairs. Connect both phase outlets. K uses fugacity divided by 101325 Pa.': '气相使用 Peng–Robinson；均相液相使用 Peng–Robinson 或完整且有来源的 NRTL 参数。请连接两个相出口。K 使用逸度除以 101325 Pa 的标准态。',
  'Homogeneous Gibbs equilibrium. Vapor uses Peng–Robinson; liquid uses Peng–Robinson or complete sourced NRTL pairs. Connect both phase outlets. Equilibrium predicts the final state, not reaction rates or reactor size.': '均相 Gibbs 平衡。气相使用 Peng–Robinson；液相使用 Peng–Robinson 或完整且有来源的 NRTL 参数。请连接两个相出口。平衡预测最终状态，不计算反应速率或反应器尺寸。',
  'Define kinetic or equilibrium reactions, then assign them to a reaction set. Each reactor uses one reaction type.': '定义动力学或平衡反应并分配到反应集。每台反应器采用一种反应类型。',
  'New equilibrium reaction': '新平衡反应',
  'Add equilibrium reaction': '添加平衡反应',
  'Add a reaction before selecting set members.': '请先添加反应，再选择反应集成员。',
  'Fugacity-based equilibrium. Use the formation Gibbs energy data or enter a positive equilibrium constant for the stated temperature range. No kinetic rate is calculated.': '基于逸度的平衡。使用生成 Gibbs 能数据，或填写在指定温度范围适用的正平衡常数。不计算动力学速率。',
  'Equilibrium constant': '平衡常数',
  'From formation Gibbs energy': '从生成 Gibbs 能计算',
  'Specified constant': '指定常数',
  'Equilibrium constant value': '平衡常数值',
  'Minimum equilibrium temperature / K': '平衡数据适用最低温度 / K',
  'Maximum equilibrium temperature / K': '平衡数据适用最高温度 / K',
  'Equilibrium results outside the specified temperature range fail the run checks.': '平衡结果超出指定温度范围时，不通过计算检查。',
  'Standard formation enthalpy · 298.15 K': '标准生成焓 · 298.15 K',
  'Standard formation Gibbs energy · 298.15 K': '标准生成 Gibbs 能 · 298.15 K',
  'A recorded zero has no qualified thermochemical reference. It cannot establish reaction energy or equilibrium accuracy.': '记录中的零值缺少确认的热化学依据，不能证明反应能量或平衡计算的准确性。',
  'Missing formation data prevents the corresponding reaction energy or Gibbs equilibrium checks.': '缺少生成物性数据时，无法进行对应的反应能量或 Gibbs 平衡检查。',
  'K applies to the complete stoichiometric equation, using fugacity divided by 101325 Pa.': 'K 对应完整的化学计量方程，采用逸度除以 101325 Pa 定义无量纲活度。',
  'Maximum |ln Q − ln K|': '最大 |ln Q − ln K|',
  'Temperature residual / tolerance': '温度残差 / 容差',
  'Pressure residual / tolerance': '压力残差 / 容差',
  'Mass flow residual / tolerance': '质量流量残差 / 容差',
  'See Checks for the failed run.': '请在检查面板查看本次失败的计算。',
  'Absorption / Stripping': '吸收 / 气提',
  'Absorption': '吸收', 'Stripping': '气提',
  'Equilibrium stage column': '平衡级塔',
  'Stage residuals': '逐级残差',
  'Liquid 1 / mol/s': '液相 1 / mol/s', 'Liquid 2 / mol/s': '液相 2 / mol/s',
  'Component / mol/s': '组分 / mol/s', 'Energy / kW': '能量 / kW',
  'Relative fugacity': '相对逸度残差', 'Fugacity / Pa': '逸度残差 / Pa',
  'Inlet equilibrium': '入口状态平衡',
  'Temperature and pressure': '温度和压力',
  'U and area': '传热系数和面积', 'Size area': '计算面积',
  'Flow direction': '流向', 'Co-current': '并流', 'Counter-current': '逆流',
  'Heat-transfer area': '传热面积', 'Overall heat-transfer coefficient': '总传热系数',
  'Numerical controls': '数值求解设置',
  'ODE absolute tolerance': 'ODE 绝对容差', 'ODE relative tolerance': 'ODE 相对容差',
  'Steady-state tolerance': '稳态容差', 'Initial time-step count': '初始时间步划分数',
  'Species residual': '物种残差', 'Energy residual': '能量残差',
  'Backtracks': '回溯次数', 'Newton': '牛顿法', 'Time stepping': '时间步进',
  'Effective physical tolerance': '有效物理残差容差', 'CSTR diagnostics · Unvalidated': 'CSTR 诊断 · 尚未通过验证',
  'Predictive mixtures · Original UNIFAC': '预测混合物 · 原始 UNIFAC',
  'Original UNIFAC groups': '原始 UNIFAC 基团',
  'Generic aqueous equilibrium': '通用水溶液平衡', 'Model JSON': '模型 JSON',
  'Define aqueous species, reactions and solid phases in Model JSON.': '在模型 JSON 中定义水溶液物种、反应和固相。',
  'Sources and scope': '来源和适用范围', 'Result JSON': '结果 JSON',
  'Aqueous database': '水溶液数据库', 'Custom reactions': '自定义反应',
  'Define the calculation in Model JSON.': '在模型 JSON 中定义计算。',
  'Water evaporator · IF97': '水蒸发器 · IF97', 'Wet solid thermal dryer · IF97': '湿固体热干燥器 · IF97',
  'NaCl cooling crystallizer': 'NaCl 冷却结晶器', 'NaCl membrane evaporator': 'NaCl 膜蒸发器',
  'Wet NaCl crystal dryer': '湿 NaCl 晶体干燥器', 'Liquid pressure': '液相压力',
  'Vapor pressure': '蒸气压力', 'Dissolved NaCl': '溶解 NaCl', 'Halite crystals': '石盐晶体',
  'Net crystal formation': '净生成晶体量',
  'NaCl mass including crystal precipitation': '含析晶的 NaCl 质量',
  'Complete solution/crystal/vapor thermal energy': '溶液、晶体与蒸气的完整能量',
  'Halite complementarity': '石盐相互补条件', 'Membrane water chemical-potential equilibrium': '膜两侧水化学势平衡',
  'Binary fully dissociated NaCl + water + anhydrous halite, 298.15–370 K, liquid 0.1 MPa. Equal water chemical potentials across an ideal salt-retaining membrane determine vacuum-side vapor pressure. Total energy includes solution excess enthalpy, dissolution/crystallization and IF97 vapor. Final vapor is conditioned to its reported outlet state. Fully dry endpoint is restricted to wet anhydrous halite with free water. No adsorption, hydrate/capillary water, mixed salts, drying rates, membrane area, residence time or industrial sizing.': '完全解离的二元 NaCl、水与无水石盐模型，适用温度 298.15–370 K，液相压力 0.1 MPa。理想截盐膜两侧水化学势相等，用于求解真空侧蒸气压力。完整能量包含溶液过量焓、溶解与结晶以及 IF97 蒸气焓；最终蒸气调节至所列出口状态。完全干燥端点仅用于含自由水的湿无水石盐。不预测吸附、结晶水或毛细水、混合盐、干燥速率、膜面积、停留时间或工业尺寸。',
  'Liquid water': '液态水', 'Water vapor': '水蒸气', 'Water removed': '除水量',
  'Latent heat': '汽化潜热', 'Inert solid': '惰性固体', 'Mass': '质量',
  'Free-water mass': '自由水质量', 'Liquid/vapor saturation pressure': '气液饱和压力',
  'Complete thermal energy': '完整热量衡算',
  'A source-tagged complete batch enthalpy model is required, including solution excess enthalpy, mineral and vapor contributions.': '需要有来源的完整批次焓模型，包含溶液过量焓、矿物和蒸气的贡献。',
  'Equilibrium pure-water evaporation/boiling of a specified batch, optionally with qualified inert free-water wet solids. Exact material/enthalpy ledger for the stated models. No dissolved salts, capillary/bound water, adsorption, crystallization, carrier-gas sizing, particle transport, drying kinetics, heat-transfer area or residence-time prediction.': '指定批次的纯水平衡蒸发／沸腾，可包含符合条件、含自由水的惰性湿固体。按所用模型闭合物料与焓。不预测溶解盐、毛细／结合水、吸附、结晶、载气用量、颗粒传递、干燥速率、换热面积或停留时间。',
  'Closed nonvolatile-solute batch with actual native aqueous/mineral equilibrium after water removal; hydrate water included. Caloric and vapor fugacity qualification belong to their explicit providers. No particle sizing, drying rate, residence-time, fully dry product or omitted volatile species prediction.': '封闭的非挥发性溶质批次在除水后重新求解原生水溶液与矿物平衡，并计入结晶水。热物性和蒸气逸度须由明确的模型提供并验证。不预测粒径、干燥速率、停留时间、完全干燥产品或未纳入的挥发性物种。',
  'Aqueous equilibrium': '水溶液平衡', 'Aqueous species': '水溶液物种', 'Physical checks': '物理检查',
  'Activity correlations': '活度关联式', 'Cake': '滤饼', 'Filtrate': '滤液', 'Dried product': '干燥产品',
  'Charge': '电荷', 'Density': '密度', 'Inlet': '入口', 'Vapor': '气相',
  'Explicit batch inventory divided by the specified flow-basis time. Aqueous density is calculated; slurry bulk density and thermal properties are unavailable.': '按指定时间将批次物料换算为流量。水溶液密度已计算；浆料整体密度和热物性尚不可用。',
  'Specified component mass splits for existing solids; dissolved ions follow liquid, with no chemistry, particle-size kinetics or thermal prediction.': '按指定比例分配已有固体的组分质量。溶解离子随液相分配；不预测后续化学反应、粒径动力学或热过程。',
  'Specified isothermal water removal; all other components assumed nonvolatile and inert. No gas sizing, drying kinetics, boiling-point elevation, post-drying salt equilibrium or depletion-limit phase prediction.': '按指定量等温去除水，其余组分视为不挥发且不反应。不计算气体用量、干燥动力学、沸点升高、干燥后盐平衡或溶剂耗尽时的相态。',
  'Total condenser. Stage 1 is the condenser; the last stage is the reboiler.': '全凝器。第 1 级是冷凝器，最后一级是再沸器。',
  'Bubble point': '泡点法', 'Solver': '求解器',
  'Pitzer · concentrated aqueous salts': 'Pitzer · 浓盐水溶液',
  'SIT · aqueous ion interactions': 'SIT · 水溶液离子相互作用',
  'PHREEQC · ion association': 'PHREEQC · 离子缔合', 'Ammonia · ion association': '氨 · 离子缔合',
  'Property': '物性', 'Value': '数值', 'Element': '元素', 'Dissolved amount': '溶解量',
  'Water activity': '水活度', 'Water mass': '水质量', 'Solution volume': '溶液体积',
  'Solid': '固体', 'Formula': '化学式', 'Amount': '物质的量', 'Saturation index': '饱和指数',
  'Check': '检查', 'Actual': '实际值', 'Expected': '目标值', 'Tolerance': '容差',
  'Isothermal aqueous speciation and requested equilibrium phases. Process enthalpy and heat capacity are unavailable. Experimental accuracy is not assessed.': '等温水溶液物种分布及指定固相平衡。过程焓和热容尚不可用，实验准确性尚未验证。',
  'Imported result. Run to recompute.': '已导入结果，运行以重新计算。',
  'Model edited. Run to recompute.': '模型已修改，运行以重新计算。',
  'Calculating locally…': '正在本机计算…', 'Aqueous model JSON': '水溶液模型 JSON',
  'Adiabatic, nonreactive equilibrium stages. Connect 2–6 feeds, including top and bottom stages, and both products. Review actual phase residuals after solving.': '绝热、非反应平衡级。连接 2–6 股进料，包括塔顶和塔底级，以及两个产品出口。求解后检查真实相平衡残差。',
  'Native solver convergence and material checks passed. Phase accuracy requires reviewing these raw residuals, especially trace components.': '原生求解器已收敛并通过物料检查。相平衡精度需要检查这些真实残差，尤其是微量组分。',
  'Connect vapor and both liquid outlets, including absent phases. Specified temperature and pressure calculate the external duty; liquid slots are identified by composition.': '连接气相和两个液相出口，包括当前不存在的相。指定温度和压力后计算外部热负荷；液相槽位通过组分识别。',
  'Separate hot and cold channels without mixing or ambient heat loss. U and area calculate both outlets; area sizing uses U and the hot outlet temperature.': '冷热通道独立，无混合或环境热损失。传热系数和面积用于计算两侧出口；面积计算采用传热系数和热侧出口温度。'
});
