# 数据

PostgreSQL 里的表，用 Drizzle 定义，由迁移脚本建立；Redis 里放到期就该消失的短时数据。时间都存成带时区的时间戳（`timestamptz`）。家长、家庭这些由本站建立的记录，编号都是 UUID，由数据库生成；孩子和记住的设备的编号由后端生成，因为加密时要用到（见“孩子个人信息的密文”）；年级、学科和书本的编号由平台团队在迁移脚本里写定。

表里只记数据现在的样子，不记是谁做的；谁在什么时候做了什么，记在审计表 `audit_events` 里。

## 长度

- “字”按看到的一个字符算，见 `rules.md` 的“家长账号”。
- 名字、家庭名称和孩子的昵称另有字节上限：UTF-8 的字节数不超过字数上限的 16 倍，名字和家庭名称 320 字节，昵称 160 字节。接口检查，数据库也用 `octet_length` 约束检查；超过时的提示和字数超过时一样。
- 孩子的密码最多 32 个字符，也不超过 128 字节。

## parents：家长

| 字段              | 类型              | 说明                                                                 |
| ----------------- | ----------------- | -------------------------------------------------------------------- |
| `id`              | uuid，主键        | 本站的家长编号，也是 JWT 里的家长编号                                |
| `oidc_issuer`     | text，必填        | Logto 的 issuer                                                      |
| `oidc_subject`    | text，必填        | Logto 给的 `sub`，也是调 Logto 管理 API 删除用户时的用户编号         |
| `name`            | text，必填        | 显示的名字，1–20 个字；建立记录时从 Logto 取，之后家长在个人设置里改 |
| `email`           | text，可空        | 邮箱，每次登录从 Logto 更新；Logto 没给时为空                        |
| `consent_version` | text，必填        | 最近一次登录时同意的协议版本                                         |
| `consented_at`    | timestamptz，必填 | 最近一次登录回到本站、同意协议的时间，也就是最后一次登录的时间       |
| `created_at`      | timestamptz，必填 | 建立的时间                                                           |
| `updated_at`      | timestamptz，必填 | 最后一次修改这一行的时间                                             |

- `(oidc_issuer, oidc_subject)` 唯一。
- 名字和邮箱是家长的个人信息，不写进日志，列进日志的遮挡列表。
- 删除家长就是删掉这一行，他在 `family_members` 和 `join_requests` 里的行跟着删掉；只有他不是任何家庭的管理员时才能删（见 `rules.md` 的“删除账号”）。

## families：家庭

| 字段         | 类型              | 说明                                    |
| ------------ | ----------------- | --------------------------------------- |
| `id`         | uuid，主键        | 家庭编号，出现在地址和接口路径里        |
| `name`       | text，必填        | 1–20 个字（按字符数），去掉前后空格     |
| `timezone`   | text，必填        | IANA 时区的标准名，别名先换成标准名再存 |
| `code`       | text，必填，唯一  | 家庭码，正好 6 个字符（数据库约束检查） |
| `created_at` | timestamptz，必填 |                                         |
| `updated_at` | timestamptz，必填 | 最后一次改名称、时区或家庭码的时间      |

- 家庭码拿到就能申请加入这个家庭，不写进日志：查家庭码的请求地址在日志里写成 `/api/family-codes/[redacted]`。
- 家庭名称是家长起的，可能带着家里人的名字，不写进日志，列进日志的遮挡列表。
- 删除家庭就是删掉这一行，`family_members`、`join_requests`、`children`（连同孩子的设备和分派的书）和 `family_books` 里这个家庭的行跟着删掉，Redis 里这个家庭的孩子的登录链接也删掉。

## family_members：家庭里的家长

| 字段        | 类型                                      | 说明                   |
| ----------- | ----------------------------------------- | ---------------------- |
| `family_id` | uuid，必填，引用 `families`，跟着家庭删除 |                        |
| `parent_id` | uuid，必填，引用 `parents`，跟着家长删除  |                        |
| `role`      | text，必填，`admin` 或 `member`           | 管理员或普通家长       |
| `joined_at` | timestamptz，必填                         | 加入的时间，用来排顺序 |

- 主键是 `(family_id, parent_id)`；另在 `parent_id` 上建索引，查一位家长的全部家庭时用。
- 每个家庭最多一个 `admin`：在 `family_id` 上建只包括 `role = 'admin'` 的唯一索引。至少一个由业务保证：创建家庭时同时写入管理员；设为管理员在一个事务里把两人的角色对调；管理员不能离开，也不能被移出，是任何家庭的管理员时也不能删除自己的账号；在 Logto 控制台里删掉的管理员，由同一个事务把管理员交给其余家长里 `joined_at` 最早的一位。
- 移出和离开就是删掉这一行，不另留记录。

## join_requests：加入申请

| 字段                        | 类型                                      | 说明                                                      |
| --------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| `id`                        | uuid，主键                                |                                                           |
| `family_id`                 | uuid，必填，引用 `families`，跟着家庭删除 | 申请加入的家庭                                            |
| `parent_id`                 | uuid，必填，引用 `parents`，跟着家长删除  | 申请人                                                    |
| `code`                      | text，必填                                | 申请时用的家庭码，正好 6 个字符（数据库约束检查）         |
| `status`                    | text，必填                                | `pending`、`approved`、`rejected`、`withdrawn`、`expired` |
| `created_at`                | timestamptz，必填                         | 发出的时间                                                |
| `closed_at`                 | timestamptz，可空                         | 同意、拒绝、撤回或作废的时间                              |
| `dismissed_by_applicant_at` | timestamptz，可空                         | 申请人点「知道了」的时间                                  |

- 同一位家长对同一个家庭最多一个 `pending`：在 `(family_id, parent_id)` 上建只包括 `status = 'pending'` 的唯一索引。
- 更换家庭码时，在同一个事务里把这个家庭的 `pending` 申请改成 `expired`。
- 「知道了」只填对应的时间。管理员这边只显示等待中的申请，没有「知道了」。申请跟着家庭或申请人一起删掉，其余时候不删。

## children：孩子

| 字段                   | 类型                                      | 说明                                                                                                                                                                                                 |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | uuid，主键                                | 孩子编号，也是孩子 JWT 里的编号；由后端生成                                                                                                                                                          |
| `family_id`            | uuid，必填，引用 `families`，跟着家庭删除 | 孩子属于的家庭                                                                                                                                                                                       |
| `nickname`             | text，必填                                | 昵称的密文；明文去掉前后空格后 1–10 个字，不超过 160 字节                                                                                                                                            |
| `account`              | text，必填                                | 账号的密文；明文是 1–20 个小写字母和数字                                                                                                                                                             |
| `account_lookup`       | text，必填                                | 账号的查找值：家庭编号加账号的 HMAC-SHA256，写成十六进制                                                                                                                                             |
| `password_hash`        | text，可空                                | argon2id 的散列字符串，带着参数；为空表示还没设密码                                                                                                                                                  |
| `password_setup_until` | timestamptz，可空                         | 还没设密码时，用家庭码和账号登录能设密码的期限：添加孩子和重设密码时写入当时的时间加 48 小时，设了密码后清空；迁移前就已经添加、还没设密码的孩子为空，只能扫码设或者等家长重设。扫码登录设密码不看它 |
| `sessions_valid_after` | timestamptz，必填                         | 在这之前签发的孩子 JWT 一律不认，按整秒比较；添加孩子时写入当时的时间，重设密码时写入当时的时间进到下一个整秒，所以同一秒里早一点签发的也不认                                                        |
| `created_at`           | timestamptz，必填                         | 添加的时间，用来排顺序                                                                                                                                                                               |
| `updated_at`           | timestamptz，必填                         | 最后一次修改这一行的时间                                                                                                                                                                             |

- `(family_id, account_lookup)` 唯一，保证账号在家庭内唯一；登录时也按它查找。
- `(id, family_id)` 唯一，给 `book_assignments` 引用，保证书只分派给本家庭的孩子。
- 昵称、账号和设备名称是孩子的个人信息：加密保存，不写进日志，列进日志的遮挡列表。密码不写进日志，也不存明文。
- `sessions_valid_after`、`password_setup_until` 和孩子 JWT 的签发时间都取数据库的当前时间，不取后端实例的时钟。
- 重设密码：在一个事务里清空 `password_hash`、写入 `password_setup_until` 和 `sessions_valid_after`、删掉这个孩子的全部 `child_devices`。
- 监护人同意记在审计表里（动作 `child.created`，细节带同意文字的版本），不随孩子删除。
- 删除孩子就是删掉这一行，记住的设备和分派给他的书跟着删掉，Redis 里他的登录链接也删掉。

## child_devices：记住的设备

| 字段            | 类型                                      | 说明                                         |
| --------------- | ----------------------------------------- | -------------------------------------------- |
| `id`            | uuid，主键                                | 家长撤销一台设备时用；由后端生成             |
| `child_id`      | uuid，必填，引用 `children`，跟着孩子删除 |                                              |
| `token_hash`    | text，必填                                | 这台浏览器的设备令牌的 SHA-256，写成十六进制 |
| `name`          | text，必填                                | 设备名称的密文，记住时从浏览器得出           |
| `remembered_at` | timestamptz，必填                         | 记住的时间                                   |
| `last_used_at`  | timestamptz，必填                         | 最近一次登录的时间                           |
| `expires_at`    | timestamptz，必填                         | `last_used_at` 加 30 天                      |

- `(child_id, token_hash)` 唯一：一台浏览器记住几个孩子时共用一个设备令牌，每个孩子一行。
- 孩子用密码或扫码登录并记住这台设备时，每次都签发新的设备令牌：浏览器旧令牌下、同一个家庭的孩子还没过期的行，在同一个事务里换成新令牌的散列；别的家庭的行不动，它们的令牌已经不在这台浏览器里，到期后当过期设备删掉。点头像登录不换令牌。
- 撤销一台设备就删掉这一行；全部撤销和重设密码删掉这个孩子的全部行。
- 不勾「在这台设备上记住我」登录时，删掉这台浏览器上这个孩子的那一行。
- 孩子每次登录时，在同一个事务里删掉这个孩子已经过期的行。

## 孩子个人信息的密文

- 昵称、账号和设备名称用 AES-256-GCM 加密，每次随机的初始向量；密文带密钥编号。
- 附加认证数据（AAD）是密钥编号、表名、列名和这一行的主键，比如 `children.nickname` 加孩子编号、`child_devices.name` 加设备编号。密文换到别的行或别的列就解不开，解不开时当作程序出错。
- 已有的密文由代码写的数据迁移 `0001-bind-child-ciphertexts` 全部重新加密，之后只认带位置的格式。

## grades：年级

| 字段       | 类型                | 说明                                                                                                                          |
| ---------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`       | text，主键          | 年级编号，小写字母、数字和连字符，1–30 个字符，比如 `preschool`、`grade-1`                                                    |
| `name`     | text，必填          | 显示的名字，1–10 个字，比如“一年级”                                                                                           |
| `level`    | integer，必填，唯一 | 年级的级别数字：学前是 0，一年级是 1，六年级是 6，初一是 7，高三是 12。年级的高低按它比；以后按它给不同年龄的孩子换老师和教法 |
| `position` | integer，必填，唯一 | 显示的顺序，小的在前                                                                                                          |

- `(id, level)` 唯一，给书本表连同级别一起引用。

## subjects：学科

| 字段       | 类型                | 说明                                                                 |
| ---------- | ------------------- | -------------------------------------------------------------------- |
| `id`       | text，主键          | 学科编号，小写字母、数字和连字符，1–30 个字符，比如 `logic-thinking` |
| `name`     | text，必填          | 显示的名字，1–10 个字，比如“逻辑思维”                                |
| `position` | integer，必填，唯一 | 显示的顺序，小的在前                                                 |

## books：书本

| 字段                   | 类型                        | 说明                                                                                    |
| ---------------------- | --------------------------- | --------------------------------------------------------------------------------------- |
| `id`                   | text，主键                  | 书本编号，小写字母、数字和连字符，1–60 个字符；也是内容里这本书的文件夹名 `books/<id>/` |
| `title`                | text，必填                  | 书名，1–30 个字                                                                         |
| `intro`                | text，必填                  | 简介，1–200 个字，只是文字，可以换行                                                    |
| `min_grade_id`         | text，必填                  | 适用的最低年级                                                                          |
| `min_grade_level`      | integer，必填               | 最低年级的级别数字；和 `min_grade_id` 一起引用 `grades (id, level)`                     |
| `max_grade_id`         | text，必填                  | 适用的最高年级；只适用一个年级的书和最低年级相同                                        |
| `max_grade_level`      | integer，必填               | 最高年级的级别数字；和 `max_grade_id` 一起引用 `grades (id, level)`                     |
| `teaching_grade_id`    | text，必填                  | 教学年级，讲题和练习按它选用教法；家长和孩子的接口都不返回                              |
| `teaching_grade_level` | integer，必填               | 教学年级的级别数字；和 `teaching_grade_id` 一起引用 `grades (id, level)`                |
| `subject_id`           | text，必填，引用 `subjects` |                                                                                         |
| `status`               | text，必填                  | `active`（上架）或 `inactive`（下架）                                                   |
| `replacement_id`       | text，可空，引用 `books`    | 下架后替代它的书；不能是它自己                                                          |
| `cover_type`           | text，可空                  | 封面的格式，`webp` 或 `png`；封面导入写入                                               |
| `cover_sha256`         | text，可空                  | 封面的 SHA-256，写成十六进制；封面导入写入，取封面的地址带着它                          |
| `created_at`           | timestamptz，必填           | 加进书本表的时间，书库按它从新到旧排，相同时按 `id` 排                                  |
| `updated_at`           | timestamptz，必填           | 最后一次修改这一行的时间                                                                |

- 编号、长度和取值都有数据库约束检查，写错的迁移脚本执行失败。长度在数据库里按 `char_length` 检查。
- 三个年级都只存年级表的编号和级别，不存年级的名字。编号和级别一起引用年级表，所以级别总和年级表一致。有书在用的年级不能直接改级别：书本表跟着改的半途会违反下面的范围检查，执行失败，数据库不变；要改时，迁移脚本先去掉两条范围检查，改完级别再加回来。
- 数据库约束检查 `min_grade_level <= max_grade_level`，以及 `teaching_grade_level` 在 `min_grade_level` 和 `max_grade_level` 之间（两头都算）：最低年级高于最高年级、教学年级不在范围里的书写不进去，写它的迁移脚本执行失败，数据库不变。
- `cover_type` 和 `cover_sha256` 同时为空或同时有值；为空时书库和书本页用默认封面。
- 加书、改书、下架、删书都写成迁移脚本；有家庭获取过的书，`family_books` 的外键不让删。
- 封面在对象存储里的位置是 `books/<id>/cover.<cover_type>`。封面导入换了格式时，记下新的散列后删掉另一种格式的文件。

## family_books：家里获取的书

| 字段          | 类型                                         | 说明       |
| ------------- | -------------------------------------------- | ---------- |
| `family_id`   | uuid，必填，引用 `families`，跟着家庭删除    |            |
| `book_id`     | text，必填，引用 `books`，有记录时书不能删除 |            |
| `acquired_at` | timestamptz，必填                            | 获取的时间 |

- 主键是 `(family_id, book_id)`：一个家庭一本书只获取一次，再获取不报错。
- 移除就是删掉这一行；这本书还有孩子在读时不能删（`book_assignments` 的外键）。

## book_assignments：分派给孩子的书

| 字段          | 类型              | 说明                                       |
| ------------- | ----------------- | ------------------------------------------ |
| `child_id`    | uuid，必填        |                                            |
| `family_id`   | uuid，必填        | 孩子的家庭                                 |
| `book_id`     | text，必填        |                                            |
| `assigned_at` | timestamptz，必填 | 分派的时间，孩子首页按它从新到旧排         |
| `opened_at`   | timestamptz，可空 | 孩子第一次打开这本书的时间；为空是“新”的书 |

- 主键是 `(child_id, book_id)`。
- `(child_id, family_id)` 引用 `children (id, family_id)`，跟着孩子删除：书只能分派给本家庭的孩子。
- `(family_id, book_id)` 引用 `family_books`，有记录时那一行不能删：只能分派家里获取了的书，有孩子在读时不能移除。删除家庭时，孩子和他们的分派先跟着删掉。
- 撤回就是删掉这一行，这个孩子在这本书上的学习记录（`practice_results`、`lecture_views`、`study_sessions`）跟着删掉；再分派是新的一行，`opened_at` 为空，又算新的书，记录从头开始。
- `opened_at` 在孩子第一次打开这本书的目录页时写入。
- 只能把上架的书分派给新的孩子，由业务检查。

## lesson_units：书的单元

| 字段      | 类型                                   | 说明                                                            |
| --------- | -------------------------------------- | --------------------------------------------------------------- |
| `book_id` | text，必填，引用 `books`，跟着书本删除 |                                                                 |
| `number`  | integer，必填                          | 单元号，从 1 起                                                 |
| `title`   | text，必填                             | 单元名称，比如“判断拍号”                                        |
| `free`    | boolean，必填，默认 `true`             | `true` 表示所有家庭免费开放，`false` 表示家庭需永久解锁后才可用 |

- 主键是 `(book_id, number)`。`free` 由 `task rebuild` 从 `book.yaml` 同步，省略时默认为 `true`。

## lesson_items：题目表

| 字段         | 类型          | 说明                                                                                   |
| ------------ | ------------- | -------------------------------------------------------------------------------------- |
| `book_id`    | text，必填    |                                                                                        |
| `name`       | text，必填    | 题目名，也是对象存储里的文件夹名 `books/<书本编号>/items/<题目名>/`                    |
| `unit`       | integer，必填 | 单元号；`(book_id, unit)` 引用 `lesson_units`                                          |
| `position`   | integer，必填 | 在单元里的顺序：讲题是 0，练习从 1 起                                                  |
| `kind`       | text，必填    | `lecture`（讲题）或 `practice`（练习）                                                 |
| `parts`      | text[]，必填  | 练习的小题标号，按顺序，和题目文件里写的一样；讲题是空的                               |
| `components` | text[]，必填  | 这道题用到的组件名（题目写的和流程默认的，连同它们 `needs` 的），书本页按它列署名      |
| `sha256`     | text，必填    | 这道题的内容散列：题目文件夹里的全部文件，加上它用的流程和主题文件；取内容的地址带着它 |

- 主键是 `(book_id, name)`；`(book_id, unit, position)` 唯一。
- 只由内容导入在一个事务里整个重建（见 `architecture.md` 的“内容发布和导入”），连同 `lesson_units`；书没有内容时这本书没有行。
- 学习记录按题目名和小题标号存，不用外键引用这张表，所以重建它不动学习记录；内容导入不让删掉还有记录的题目和小题。

## practice_results：练习的小题结果

| 字段           | 类型              | 说明                                                      |
| -------------- | ----------------- | --------------------------------------------------------- |
| `child_id`     | uuid，必填        |                                                           |
| `book_id`      | text，必填        |                                                           |
| `item`         | text，必填        | 题目名                                                    |
| `part`         | text，必填        | 小题标号                                                  |
| `result`       | text，必填        | `right`（对）、`wrong`（错）或 `none`（没做：一处都没答） |
| `submitted_at` | timestamptz，必填 | 最后一次提交的时间，取数据库的当前时间                    |

- 主键是 `(child_id, book_id, item, part)`：一个小题一行，后提交的覆盖先提交的。从没提交过的小题没有行，算没做。
- `(child_id, book_id)` 引用 `book_assignments`，跟着分派删除。
- 不存孩子的答案。

## lecture_views：看完的讲题

| 字段          | 类型              | 说明                     |
| ------------- | ----------------- | ------------------------ |
| `child_id`    | uuid，必填        |                          |
| `book_id`     | text，必填        |                          |
| `item`        | text，必填        | 题目名                   |
| `finished_at` | timestamptz，必填 | 第一次讲完最后一幕的时间 |

- 主键是 `(child_id, book_id, item)`；再看完不改。
- `(child_id, book_id)` 引用 `book_assignments`，跟着分派删除。

## study_sessions：学习时间

| 字段         | 类型                  | 说明                                 |
| ------------ | --------------------- | ------------------------------------ |
| `id`         | uuid，主键            |                                      |
| `child_id`   | uuid，必填            |                                      |
| `book_id`    | text，必填            |                                      |
| `item`       | text，必填            | 题目名                               |
| `started_at` | timestamptz，必填     | 打开这道题的时间，取数据库的当前时间 |
| `seconds`    | integer，必填，默认 0 | 页面在前台的秒数                     |
| `updated_at` | timestamptz，必填     | 最后一次更新秒数的时间               |

- 孩子每打开一次一道讲题或练习一行。秒数只增不减，也不超过从 `started_at` 到更新时经过的秒数；超过时按经过的秒数存。
- `(child_id, book_id)` 引用 `book_assignments`，跟着分派删除；在 `(child_id, book_id)` 上建索引。
- 家长预览不写这张表。

## family_book_unlocks：家庭书本永久解锁授权

| 字段            | 类型                                         | 说明                                                                                                                                         |
| --------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `family_id`     | uuid，必填，引用 `families`，跟着家庭删除    | 获得解锁授权的家庭                                                                                                                           |
| `book_id`       | text，必填，引用 `books`，有记录时书不能删除 | 解锁的书本                                                                                                                                   |
| `status`        | text，必填                                   | `active`（生效）或 `revoked`（已撤销），二态模型                                                                                             |
| `unlocked_at`   | timestamptz，必填                            | 最近一次解锁生效的时间                                                                                                                       |
| `expires_at`    | timestamptz，可空                            | 预留的失效时间：`null` 表示永久解锁（当前 `#31` 全部为 `null`）；未来支持限时钥匙时，判权同时检查 `expires_at is null or expires_at > now()` |
| `revoked_at`    | timestamptz，可空                            | 撤销时间；`active` 时为空                                                                                                                    |
| `revoke_reason` | text，可空                                   | 撤销原因代码：`refund`、`slot_rental`、`account_sharing`、`reissue`、`other`；`active` 时为空                                                |
| `created_at`    | timestamptz，必填                            |                                                                                                                                              |
| `updated_at`    | timestamptz，必填                            |                                                                                                                                              |

- 主键是 `(family_id, book_id)`；不引用 `family_books`，因此家庭移除书后再重新获取时，已解锁状态仍然保留。
- 数据库约束检查 `(status = 'active') = (revoked_at is null)`。
- 预留续期规则：永久解锁（`expires_at is null`）状态下不可再消耗新钥匙；限时解锁且未过期（`expires_at > now()`）时，领取限时钥匙在原 `expires_at` 基础上顺延 `duration_days` 天，领取永久钥匙直接将 `expires_at` 置为 `null` 升级为永久解锁；已过期或已撤销时从当前数据库时间重新起算。

## unlock_keys：一次性解锁钥匙

| 字段                     | 类型                                         | 说明                                                                                                                                        |
| ------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | uuid，主键                                   | 钥匙编号                                                                                                                                    |
| `book_id`                | text，必填，引用 `books`，有记录时书不能删除 | 严格绑定的书本                                                                                                                              |
| `batch_id`               | text，必填                                   | 批次号（1–60 字符），用于按批次批量作废与对账                                                                                               |
| `code_hash`              | text，可空，唯一                             | 归一化 16 位兑换码的 SHA-256 十六进制；直达链接/导出钥匙必填，站内消息直投钥匙可为空                                                        |
| `code_hint`              | text，可空                                   | 兑换码末尾 4 位，仅用于客服对账识别，数据库永不存明文兑换码                                                                                 |
| `status`                 | text，必填                                   | `available`（待领取）、`claimed`（已领取）或 `voided`（已作废）                                                                             |
| `duration_days`          | integer，可空                                | 预留的有效时长（天）：`null` 表示永久解锁（当前 `#31` 全部为 `null`）；有值时数据库约束 `> 0`，未来领取时在未过期的 `expires_at` 上顺延叠加 |
| `delivered_to_parent_id` | uuid，可空，引用 `parents`，删除家长时置空   | 通过「消息」直接投递给某家长时填写；仅该家长可按消息领取                                                                                    |
| `claimed_family_id`      | uuid，可空，引用 `families`，删除家庭时置空  | 领取的目标家庭；删除家庭时置空，但 `status` 永久保持 `claimed`，钥匙绝不复活                                                                |
| `claimed_by_parent_id`   | uuid，可空，引用 `parents`，删除家长时置空   | 执行领取的家长                                                                                                                              |
| `claimed_at`             | timestamptz，可空                            | 领取时间                                                                                                                                    |
| `voided_at`              | timestamptz，可空                            | 作废时间                                                                                                                                    |
| `note`                   | text，可空                                   | 运维备注，最多 200 字符，不向家长展示                                                                                                       |
| `created_at`             | timestamptz，必填                            |                                                                                                                                             |

- 索引：`(book_id, status)`、`(batch_id)`、`(claimed_family_id, book_id)`。
- 兑换码在日志中一律遮挡，只在生成时随运维接口响应一次性返回并写入本机已忽略的导出文件。

## inbox_messages：家长消息

| 字段            | 类型                                                 | 说明                                                                                              |
| --------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `id`            | uuid，主键                                           | 消息编号                                                                                          |
| `parent_id`     | uuid，必填，引用 `parents`，跟着家长删除             | 接收家长                                                                                          |
| `kind`          | text，必填                                           | `notice`（系统通知/解锁回执）、`warning`（使用警告/授权撤销）、`unlock_key`（待领取解锁钥匙卡片） |
| `title`         | text，必填                                           | 标题，1–60 字                                                                                     |
| `body`          | text，必填                                           | 正文，1–500 字                                                                                    |
| `unlock_key_id` | uuid，可空，唯一，引用 `unlock_keys`，有消息时不能删 | 仅 `kind = 'unlock_key'` 时必填，直接关联投递给该家长的钥匙                                       |
| `book_id`       | text，可空，引用 `books`                             | 关联书本（用于展示书名或跳转）                                                                    |
| `read_at`       | timestamptz，可空                                    | 已读时间；为空表示未读                                                                            |
| `created_at`    | timestamptz，必填                                    | 发送时间，列表按 `(created_at DESC, id)` 游标分批                                                 |

- 索引：`(parent_id, created_at DESC, id)`，以及未读计数部分索引 `(parent_id) WHERE read_at IS NULL`。
- 数据库约束检查 `(kind = 'unlock_key') = (unlock_key_id is not null)`。

## audit_events：审计记录

| 字段            | 类型                   | 说明                                                                                           |
| --------------- | ---------------------- | ---------------------------------------------------------------------------------------------- |
| `id`            | uuid，主键             |                                                                                                |
| `occurred_at`   | timestamptz，必填      | 发生的时间，取数据库的当前时间                                                                 |
| `actor_kind`    | text，必填             | 做事的是谁：`parent`（家长）、`child`（孩子）或 `system`（本站自己，比如 webhook）             |
| `actor_id`      | uuid，可空             | 家长或孩子的编号；`system` 时为空                                                              |
| `actor_issuer`  | text，可空             | 家长的 Logto issuer，只有家长有                                                                |
| `actor_subject` | text，可空             | 家长的 Logto `sub`，只有家长有                                                                 |
| `action`        | text，必填             | 动作，见下表                                                                                   |
| `target_kind`   | text，必填             | 对象的种类：`parent`、`family`、`member`、`join_request`、`child`、`device`、`book`、`item` 等 |
| `target_id`     | text，必填             | 对象的编号；书本是书本编号，家庭成员是家长编号，题目是“<书本编号>/<题目名>”                    |
| `family_id`     | uuid，可空             | 动作所在的家庭；和家庭无关的动作为空                                                           |
| `details`       | jsonb，必填，默认 `{}` | 动作本身的少量细节，只放编号、版本和取值的种类，不放个人信息                                   |

- 不引用任何表：家长、家庭、孩子删掉后，这里的编号对不上任何东西，记录照样留着。只增不改不删。
- 和业务数据写在同一个事务里，一起提交或一起回滚。
- 不存名字、邮箱、家庭名称、孩子的昵称和账号、设备名称这些内容；改了什么只记改了哪一项，不记改成了什么。
- 在 `(family_id, occurred_at)` 和 `(target_kind, target_id)` 上建索引。

| 动作                       | 谁              | 对象         | 细节                                                            |
| -------------------------- | --------------- | ------------ | --------------------------------------------------------------- |
| `parent.created`           | 家长            | 家长         | —                                                               |
| `parent.renamed`           | 家长            | 家长         | —                                                               |
| `parent.deleted`           | 家长或 `system` | 家长         | `via`：`self` 或 `webhook`                                      |
| `family.created`           | 家长            | 家庭         | —                                                               |
| `family.updated`           | 家长            | 家庭         | `fields`：`["name"]`、`["timezone"]`                            |
| `family.code_changed`      | 家长            | 家庭         | —                                                               |
| `family.deleted`           | 家长或 `system` | 家庭         | `children`、`members`：删掉的数量                               |
| `member.admin_transferred` | 家长或 `system` | 新管理员     | `from`：原管理员的家长编号                                      |
| `member.removed`           | 家长            | 被移出的家长 | —                                                               |
| `member.left`              | 家长            | 自己         | —                                                               |
| `join_request.created`     | 家长            | 申请         | —                                                               |
| `join_request.withdrawn`   | 家长            | 申请         | —                                                               |
| `join_request.dismissed`   | 家长            | 申请         | —                                                               |
| `join_request.approved`    | 家长            | 申请         | `parentId`：申请人                                              |
| `join_request.rejected`    | 家长            | 申请         | `parentId`：申请人                                              |
| `child.created`            | 家长            | 孩子         | `consentVersion`：同意文字的版本                                |
| `child.updated`            | 家长或孩子      | 孩子         | `fields`：`["nickname"]`、`["account"]`                         |
| `child.deleted`            | 家长            | 孩子         | —                                                               |
| `child.password_reset`     | 家长            | 孩子         | —                                                               |
| `child.password_set`       | 孩子            | 孩子         | `via`：`account` 或 `qr`                                        |
| `child.login_link_created` | 家长            | 孩子         | —                                                               |
| `child.devices_revoked`    | 家长            | 孩子         | `deviceId`：撤销一台时带                                        |
| `book.acquired`            | 家长            | 书本         | —                                                               |
| `book.removed`             | 家长            | 书本         | —                                                               |
| `book.readers_changed`     | 家长            | 书本         | `added`、`removed`：孩子编号                                    |
| `book.opened`              | 孩子            | 书本         | —（只在第一次打开目录页时写）                                   |
| `practice.submitted`       | 孩子            | 题目         | `part`：小题标号；`result`：`right`、`wrong`、`none`            |
| `lecture.finished`         | 孩子            | 题目         | —（只在第一次看完时写）                                         |
| `lesson.records_deleted`   | `system`        | 题目         | `parts`：删掉的小题标号，整道题时不带；`children`：涉及的孩子数 |
| `unlock_key.batch_created` | `system`        | 书本         | `batchId`、`count`                                              |
| `unlock_key.delivered`     | `system`        | 钥匙         | `bookId`、`parentId`、`messageId`、`batchId`                    |
| `unlock_key.voided`        | `system`        | 钥匙或书本   | `batchId`（按批时）、`count`、`reason`                          |
| `book.unlocked`            | 家长            | 书本         | `keyId`、`via`（`code` 或 `inbox`）、`autoAcquired`             |
| `book.unlock_revoked`      | `system`        | 书本         | `reason`、`keyId`（按钥匙撤销时）                               |
| `book.unlock_reissued`     | `system`        | 钥匙         | `oldFamilyId`、`bookId`、`newKeyId`、`recipientParentId`        |
| `inbox.message_sent`       | `system`        | 消息         | `parentId`、`kind`、`bookId`                                    |

- 登录、退出、点头像续期、记住或去掉一台设备、学习时间的计时这些随登录和使用发生的变化，以及只读的操作，都不记。
- `book.readers_changed` 的细节加上 `recordsDeleted`：撤回时一起删掉了学习记录的孩子编号。
- 已有的「是谁做的」由迁移脚本写进这张表：`children` 的监护人同意写成 `child.created`，`join_requests.closed_by` 写成 `join_request.approved` 或 `join_request.rejected`，`family_books.acquired_by` 写成 `book.acquired`，`book_assignments.assigned_by` 写成 `book.readers_changed`；时间用原来那一行的时间。

## data_migrations：执行过的代码写的数据迁移

| 字段       | 类型              | 说明                                                                                              |
| ---------- | ----------------- | ------------------------------------------------------------------------------------------------- |
| `name`     | text，主键        | 迁移的名字，和 `apps/api/src/data-migrations/` 里的文件名一样，比如 `0001-bind-child-ciphertexts` |
| `ran_at`   | timestamptz，必填 | 执行完的时间                                                                                      |
| `checksum` | text，必填        | 执行时迁移源文件（`.ts`）的 SHA-256，换行统一成 LF 再算                                           |

- 每个迁移在一个事务里执行，执行完在同一个事务里写一行；有这一行的不再执行。执行前先核对：执行过的迁移文件改过（散列对不上）、执行过的文件不见了、新加的迁移排在执行过的前面，都报错停下，一个也不执行。

## content_migrations：执行过的内容迁移

| 字段       | 类型              | 说明                                                             |
| ---------- | ----------------- | ---------------------------------------------------------------- |
| `name`     | text，主键        | 迁移的名字，和 `apps/api/src/content-migrations/` 里的文件名一样 |
| `ran_at`   | timestamptz，必填 | 执行完的时间                                                     |
| `checksum` | text，必填        | 执行时迁移源文件（`.ts`）的 SHA-256，换行统一成 LF 再算          |

- 内容迁移把存储桶里旧格式的内容文件改写成新格式，由内容导入在检查之前按名字的顺序执行。每个迁移执行完写一行；有这一行的不再执行。执行前的核对和 `data_migrations` 一样。

## Redis 里的

都带过期时间，到期自动消失，不迁移；不放个人信息的明文。

| 键                               | 值                                         | 多久                        | 用途                                                                                                |
| -------------------------------- | ------------------------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------- |
| `login-link:<令牌的 SHA-256>`    | `{ "linkId", "childId" }`                  | 10 分钟                     | 扫码登录链接；登录成功时用一条原子命令取出并删掉                                                    |
| `login-link-status:<链接编号>`   | `{ "childId", "status", "expiresAt" }`     | 到链接过期                  | 家长查链接状态：`active`、`used`、`revoked`；键不在了就是 `expired`                                 |
| `child-login-link:<孩子编号>`    | `{ "linkId", "tokenHash" }`                | 10 分钟                     | 这个孩子现在的链接，生成新链接时用它把旧的标成 `revoked` 并删掉旧的令牌键；删除孩子时用它找到令牌键 |
| `rate:child-login:<来源>:<孩子>` | 这个窗口里的失败次数，加上正在进行的检查   | 15 分钟（从第一次尝试算起） | 同一个来源对同一个孩子的登录失败                                                                    |
| `rate:child-login:<来源>`        | 这个窗口里的失败次数，加上正在进行的检查   | 15 分钟                     | 同一个来源的孩子登录失败合计                                                                        |
| `rate:family-code:<来源>`        | 这个窗口里查不到的次数，加上正在进行的检查 | 1 小时                      | 同一个来源查家庭码查不到的次数                                                                      |
| `rate:unlock-key:<来源>`         | 这个窗口里输错解锁码的次数，含进行中       | 1 小时                      | 同一个来源查询或兑换解锁码失败次数（上限 20 次）                                                    |
| `rate:unlock-key-parent:<家长>`  | 这个窗口里输错解锁码的次数，含进行中       | 15 分钟                     | 同一个家长查询或兑换解锁码失败次数（上限 10 次）                                                    |
| `rate:ops-auth:<来源>`           | 这个窗口里运维密钥认证失败的次数           | 15 分钟                     | 同一个来源调用 `/api/ops/*` 认证失败次数（上限 10 次）                                              |

- `<来源>` 是来源 IP 的 HMAC-SHA256，写成十六进制，不存 IP 原文。`<孩子>` 是孩子编号；家庭码和账号对不上任何孩子时，用输入的家庭码和账号的 HMAC-SHA256 代替。
- 删除孩子和删除家庭时，删掉这些孩子的 `child-login-link`、它指向的 `login-link` 和 `login-link-status`。Redis 连不上时，删除孩子和删除家庭照常完成，记下错误日志；留下的键用不了（每次使用都先查数据库里的孩子），10 分钟内自己过期。

## 浏览器里存的

| 存什么               | 名字                       | 放在哪里         | 内容                                                            | 多久                                        |
| -------------------- | -------------------------- | ---------------- | --------------------------------------------------------------- | ------------------------------------------- |
| 家长的登录状态       | `thinklet_session`         | HttpOnly cookie  | 本站签发的 JWT，只有家长编号和身份种类 `parent`                 | 7 天，常用时续期                            |
| Logto 的 ID 令牌     | `thinklet_id_token`        | HttpOnly cookie  | 家长在 Logto 的编号、名字和邮箱，退出时用                       | 跟着家长的登录状态                          |
| 登录过程中的临时信息 | `thinklet_login`           | HttpOnly cookie  | state、nonce、PKCE 和登录后要回去的页面                         | 10 分钟，回调用完就清掉                     |
| 孩子的登录状态       | `thinklet_child_session`   | HttpOnly cookie  | 本站签发的 JWT，只有孩子编号和身份种类 `child`                  | 7 天，常用时续期                            |
| 记住的设备           | `thinklet_device`          | HttpOnly cookie  | 这台浏览器的设备令牌（32 字节随机数），这台浏览器记住的孩子共用 | 30 天，每次点头像登录时续期；孩子退出时留着 |
| 当前家庭             | `thinklet.currentFamilyId` | 浏览器的本地存储 | 家庭编号，不是个人信息                                          | 一直保留，切换家庭时更新                    |
| 封面图               | —                          | 浏览器的缓存     | 取封面的响应，地址带封面的散列                                  | 长期，封面换了地址就变                      |

- 这些 cookie 页面上的脚本都读不到。家长退出时清掉家长的三个 cookie；家长删除账号时也清掉这三个；孩子退出只清掉孩子的登录状态。
- 书库的筛选记在页面地址里，不存在浏览器里。

## 预置与示例数据

- 迁移脚本写入 13 个年级（学前、一年级到六年级、初一到初三、高一到高三）、4 个学科（由增量迁移 `0012_logic_thinking_subject_and_book.sql` 清理未使用的 `chinese`、`math`、`english`，新增 `logic-thinking`「逻辑思维」排在首位 `position = 1`，保留 `music` = 2、`science` = 3、`coding` = 4）与两本正式书目：
  - 「英皇乐理五级精讲」（`abrsm-theory-grade-5`，四年级到初二，教学年级六年级，学科 `music`，状态 `active`）。它的封面（画的，不是纯色，WebP）和内容一起由内容发布上传；发布以前，这本书按没有封面的书显示。
  - 「思维探险六级」（`thinking-adventure-grade-6`，五年级到初一，教学年级六年级，学科 `logic-thinking`，状态 `active`）。共 24 个原创单元（72 题），前 2 个单元免费试学，第 3–24 单元需一次性钥匙永久解锁；合规简介覆盖全书七大模块 24 个专题（不含主科名称及外部机构/课程词汇），封面（深午夜靛蓝星图精装布面，600×800 WebP）与内容一起由内容发布上传。
- 早期迁移 `0002_library_and_books.sql` 写入的 31 本示例书已由迁移 `0011_remove_sample_books.sql` 删除（同时清理这 31 本示例书在测试环境可能残留的关联行）；需要多本书验证筛选、分页或已下架替代书的集成测试和端到端测试在临时库中按需写入测试书目，纯色测试封面保留在 `apps/api/test/fixtures/sample-covers/` 供测试使用。
- 测试和设计图里的示例孩子是小米、豆豆、阿乐，学习记录只在测试和原型里，不写进迁移。

Last changed: #46 (2026-12-28)
