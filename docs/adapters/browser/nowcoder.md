# 牛客网 (Nowcoder)

**Mode**: 🌐 / 🔐 · **Domain**: `nowcoder.com`

## Commands

| Command | Description |
|---------|-------------|
| `opencli nowcoder hot` | Hot search ranking |
| `opencli nowcoder trending` | Trending posts |
| `opencli nowcoder topics` | Hot discussion topics |
| `opencli nowcoder recommend` | Recommended feed |
| `opencli nowcoder creators` | Top content creators leaderboard |
| `opencli nowcoder companies` | Hot companies for interview prep |
| `opencli nowcoder jobs` | Career category listing |
| `opencli nowcoder search <query>` | Search content and moment posts (type: post/all; default: post) |
| `opencli nowcoder suggest <query>` | Search suggestions |
| `opencli nowcoder experience` | Interview experience posts |
| `opencli nowcoder referral` | Internal referral posts |
| `opencli nowcoder salary` | Salary disclosure posts |
| `opencli nowcoder papers` | Interview question bank by company & job |
| `opencli nowcoder practice` | Categorized practice questions with progress |
| `opencli nowcoder notifications` | Unread message summary |
| `opencli nowcoder detail <id>` | Content or moment detail (numeric ID, UUID, or canonical URL) |
| `opencli nowcoder comments <id>` | Mine comments, authors, and reply relationships |

## Usage Examples

```bash
# Hot search ranking
opencli nowcoder hot --limit 10

# Search for interview experiences
opencli nowcoder search "bilibili" --type post --limit 5

# Search suggestions
opencli nowcoder suggest "java"

# Browse interview experience posts
opencli nowcoder experience --limit 10

# View a specific post detail (use the ID or URL returned by list commands)
opencli nowcoder detail 912885704667987968

# Read up to 20 top-level comments
opencli nowcoder comments 3e22dc2df03d4227ab70ea9c2d896086 --limit 20

# Build a structured comment tree, including up to 20 replies per root comment
opencli nowcoder comments 3e22dc2df03d4227ab70ea9c2d896086 --with-replies --replies-limit 20 -f json

# Keep high-engagement comments and sort by likes
opencli nowcoder comments 3e22dc2df03d4227ab70ea9c2d896086 --with-replies --min-likes 5 --min-replies 1 --sort likes

# Keep comments with fetched direct replies and sort by that structural count
opencli nowcoder comments 3e22dc2df03d4227ab70ea9c2d896086 --with-replies --min-direct-replies 1 --sort direct-replies

# Track comments by a stable author ID
opencli nowcoder comments 3e22dc2df03d4227ab70ea9c2d896086 --with-replies --author-id 943123728 -f json

# Interview question bank for Java at Huawei
opencli nowcoder papers --job 11002 --company 239

# Practice questions for software development
opencli nowcoder practice --job 11226 --limit 10

# Hot companies for C++ positions
opencli nowcoder companies --job 11003

# JSON output
opencli nowcoder trending -f json

# Verbose mode
opencli nowcoder hot -v
```

## Comment Mining Semantics

`replies` always contains Nowcoder's server-reported total. When `--with-replies` is used, `direct_replies` contains the number of direct child edges in the fetched result; otherwise it is `null`.

A truncated reply whose ancestor is absent keeps its `parent_id`, returns `depth: null`, and sets `ancestry_complete: false`. Known edges inside an incomplete component are still ordered parent-first.

## Prerequisites

- **Public commands** (hot, trending, topics, recommend, creators, companies, jobs, comments): No login required
- **Cookie commands** (all others): Chrome running and **logged into** nowcoder.com, [Browser Bridge extension](/guide/browser-bridge) installed

## Post identity

Nowcoder post feeds contain two distinct entities. `search` and `experience` identify them from the service's `contentType` discriminator and return `post_type`, a round-trippable `id`, `uuid`, `entity_id`, canonical `url`, stable author fields, and the entity's creation time.

- `content` uses a numeric `id`, `/discuss/<id>`, the content-data detail endpoint, and `createTime`.
- `moment` uses its 32-character UUID as `id`, `/feed/main/detail/<uuid>`, the moment-data detail endpoint, and `createdAt`.

Pass the returned `id` or `url` to `nowcoder detail`. A content UUID is metadata and is not a valid `/discuss/` identifier; a moment's numeric `entity_id` is not accepted by the moment detail endpoint.

## Detail interaction metrics

`nowcoder detail` exposes the five public interaction counts returned in Nowcoder's `frequencyData`:

- `likes` comes from `likeCnt`.
- `collects` comes from `followCnt`, which the detail UI labels as 收藏.
- `comments` comes from `commentCnt`, falling back to `totalCommentCnt` when needed.
- `shares` comes from `shareCnt`.
- `views` comes from `viewCnt`.

Each count has a matching `<metric>_status`. A present non-negative integer, including a real `0`, is returned with `available`. A missing or malformed field is returned as `null` with `unavailable`; OpenCLI does not replace unavailable data with a fabricated zero.
