use reqwest::{StatusCode, Url};
use scraper::{ElementRef, Html};
use serde::Serialize;
use serde_json::Value;
use tauri::ipc;

use super::reader::{
    download_image, manifest_key, put_manifest, Manifest, ReaderChapter, MANIFESTS,
};
use super::sources::{
    lib_client, parse_ranobe, ranobe_request, read_limited_body, valid_lib_id, MangaSource,
    SourceError,
};

const MAX_DEPTH: usize = 32;
const MAX_NODES: usize = 25_000;
const MAX_IMAGES: usize = 32;
const MAX_CONTENT_BYTES: usize = 2 * 1024 * 1024;

#[derive(Default, Serialize)]
struct NovelNode {
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_url: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    children: Vec<Self>,
}

impl NovelNode {
    fn element(kind: &'static str, children: Vec<Self>) -> Self {
        Self {
            kind,
            children,
            ..Self::default()
        }
    }

    fn has_content(&self) -> bool {
        self.image.is_some()
            || self
                .text
                .as_ref()
                .is_some_and(|text| !text.trim().is_empty())
            || self.children.iter().any(Self::has_content)
    }

    fn text(text: &str) -> Self {
        Self {
            kind: "text",
            text: Some(text.to_owned()),
            ..Self::default()
        }
    }
}

#[derive(Serialize)]
pub struct NovelContent {
    blocks: Vec<NovelNode>,
    images: Option<String>,
}

#[derive(Default)]
struct ChapterParser {
    count: usize,
    urls: Vec<Url>,
}

pub(super) fn chapter_key(volume: &str, number: &str) -> Option<String> {
    let valid = |part: &str| {
        part.len() <= 32
            && part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
    };
    (valid(volume) && valid(number) && !number.is_empty()).then(|| format!("{volume}:{number}"))
}

fn attachment_url(value: &str) -> Option<Url> {
    if value.len() > 2048 {
        return None;
    }
    let url = Url::parse("https://ranobelib.me").ok()?.join(value).ok()?;
    (url.scheme() == "https"
        && url.host_str() == Some("ranobelib.me")
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
        && url.path().starts_with("/uploads/ranobe/")
        && !url.path().contains('%')
        && url.path().contains("/chapters/"))
    .then_some(url)
}

impl ChapterParser {
    const fn visit(&mut self, depth: usize) -> Result<(), SourceError> {
        self.count += 1;
        if depth > MAX_DEPTH || self.count > MAX_NODES {
            return Err(SourceError::Parse);
        }
        Ok(())
    }

    fn image(&mut self, source: &str, alt: Option<&str>) -> Option<NovelNode> {
        let url = attachment_url(source)?;
        if self.urls.len() >= MAX_IMAGES {
            return None;
        }
        let index = self.urls.len();
        let image_url = url.as_str().to_owned();
        self.urls.push(url);
        Some(NovelNode {
            kind: "image",
            text: alt.map(|text| text.chars().take(250).collect()),
            image: Some(index),
            image_url: Some(image_url),
            ..NovelNode::default()
        })
    }

    fn html(
        &mut self,
        element: ElementRef<'_>,
        depth: usize,
    ) -> Result<Vec<NovelNode>, SourceError> {
        let mut nodes = Vec::new();
        for child in element.children() {
            self.visit(depth)?;
            if let Some(text) = child.value().as_text() {
                nodes.push(NovelNode::text(text));
            } else if let Some(child) = ElementRef::wrap(child) {
                let name = child.value().name();
                if matches!(
                    name,
                    "script" | "style" | "iframe" | "template" | "svg" | "math" | "object"
                ) {
                    continue;
                }
                if name == "img" {
                    if let Some(image) = child
                        .attr("src")
                        .and_then(|src| self.image(src, child.attr("alt")))
                    {
                        nodes.push(image);
                    }
                    continue;
                }
                let children = self.html(child, depth + 1)?;
                let kind = match name {
                    "p" => "paragraph",
                    "figure" => "group",
                    "figcaption" => "caption",
                    "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => "heading",
                    "b" | "strong" => "bold",
                    "i" | "em" => "italic",
                    "s" | "del" => "strike",
                    "sup" => "superscript",
                    "blockquote" => "quote",
                    "ul" => "bulletList",
                    "ol" => "orderedList",
                    "li" => "listItem",
                    "br" => "break",
                    "hr" => "divider",
                    "pre" => "pre",
                    "a" => "reference",
                    _ => {
                        nodes.extend(children);
                        continue;
                    }
                };
                nodes.push(NovelNode::element(kind, children));
            }
        }
        Ok(nodes)
    }

    fn document(
        &mut self,
        value: &Value,
        attachments: &[Value],
        depth: usize,
    ) -> Result<Vec<NovelNode>, SourceError> {
        self.visit(depth)?;
        let kind = value["type"].as_str().ok_or(SourceError::Parse)?;
        if kind == "text" {
            let text = value["text"].as_str().ok_or(SourceError::Parse)?;
            let mut node = NovelNode::text(text);
            if let Some(marks) = value["marks"].as_array() {
                for mark in marks.iter().take(8) {
                    let kind = match mark["type"].as_str() {
                        Some("bold") => "bold",
                        Some("italic") => "italic",
                        Some("strike") => "strike",
                        Some("link") => "reference",
                        _ => continue,
                    };
                    node = NovelNode::element(kind, vec![node]);
                }
            }
            return Ok(vec![node]);
        }
        if kind == "image" {
            let attrs = &value["attrs"];
            let images = attrs["images"]
                .as_array()
                .into_iter()
                .flatten()
                .take(MAX_IMAGES)
                .filter_map(|entry| {
                    let id = &entry["image"];
                    let attachment = attachments.iter().find(|item| {
                        id.as_str().is_some_and(|id| {
                            item["name"].as_str() == Some(id) || item["id"].as_str() == Some(id)
                        }) || id
                            .as_u64()
                            .is_some_and(|id| item["id"].as_u64() == Some(id))
                    })?;
                    self.image(
                        attachment["url"].as_str()?,
                        entry["alt"]
                            .as_str()
                            .or_else(|| attrs["description"].as_str()),
                    )
                })
                .collect();
            if attrs["images"].as_array().is_none_or(Vec::is_empty) {
                return Ok(attrs["src"]
                    .as_str()
                    .and_then(|src| {
                        self.image(
                            src,
                            attrs["alt"]
                                .as_str()
                                .or_else(|| attrs["description"].as_str()),
                        )
                    })
                    .into_iter()
                    .collect());
            }
            return Ok(images);
        }

        let mut children = Vec::new();
        if let Some(content) = value["content"].as_array() {
            for child in content {
                children.extend(self.document(child, attachments, depth + 1)?);
            }
        }
        let kind = match kind {
            "paragraph" => "paragraph",
            "heading" => "heading",
            "blockquote" => "quote",
            "bulletList" | "bullet_list" => "bulletList",
            "orderedList" | "ordered_list" => "orderedList",
            "listItem" | "list_item" => "listItem",
            "hardBreak" | "hard_break" => "break",
            "horizontalRule" | "horizontal_rule" => "divider",
            "codeBlock" | "code_block" => "pre",
            _ => return Ok(children),
        };
        Ok(vec![NovelNode::element(kind, children)])
    }
}

fn parse_content(chapter: &Value) -> Result<(Vec<NovelNode>, Vec<Url>), SourceError> {
    let mut parser = ChapterParser::default();
    let content = &chapter["content"];
    let mut blocks = if let Some(html) = content.as_str() {
        let html = Html::parse_fragment(html);
        parser.html(html.root_element(), 0)?
    } else if content["type"] == "doc" {
        let attachments = chapter["attachments"]
            .as_array()
            .map_or_default(Vec::as_slice);
        if attachments.len() > 1024 {
            return Err(SourceError::Parse);
        }
        parser.document(content, attachments, 0)?
    } else {
        return Err(SourceError::Parse);
    };
    blocks.retain(|node| {
        node.kind != "text"
            || node
                .text
                .as_ref()
                .is_some_and(|text| !text.trim().is_empty())
    });
    if !blocks.iter().any(NovelNode::has_content) {
        return Err(SourceError::Parse);
    }

    let mut formatted = Vec::new();
    let mut inline = Vec::new();
    for block in blocks {
        if matches!(
            block.kind,
            "text" | "bold" | "italic" | "strike" | "superscript" | "reference" | "break"
        ) {
            inline.push(block);
            continue;
        }
        if !inline.is_empty() {
            formatted.push(NovelNode::element("paragraph", std::mem::take(&mut inline)));
        }
        formatted.push(block);
    }
    if !inline.is_empty() {
        formatted.push(NovelNode::element("paragraph", inline));
    }
    Ok((formatted, parser.urls))
}

#[tauri::command]
pub async fn manga_novel_open(
    chapter: ReaderChapter,
    nsfw: bool,
) -> Result<NovelContent, SourceError> {
    let id = &chapter.manga_id;
    let volume = chapter.volume.as_deref().unwrap_or_default();
    if chapter.source != MangaSource::RanobeLib
        || !valid_lib_id(id)
        || chapter_key(volume, &chapter.number).is_none()
        || chapter.chapter_id.parse::<u64>().is_err()
    {
        return Err(SourceError::Unsupported);
    }
    let client = lib_client(chapter.proxy_url.as_deref())?;
    let title = client
        .get(ranobe_request(&client, &format!("/manga/{id}")))
        .await?;
    if parse_ranobe(&title["data"], nsfw).is_none() {
        return Err(SourceError::Blocked);
    }
    let mut request = ranobe_request(&client, &format!("/manga/{id}/chapter"))
        .query(&[("volume", volume), ("number", &chapter.number)]);
    if let Some(branch) = chapter.branch {
        request = request.query(&[("branch_id", branch)]);
    }
    let response = client.dispatch(request).await?;
    let status = response.status();
    let is_json = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with("application/json"));
    if status == StatusCode::PAYMENT_REQUIRED {
        return Err(SourceError::PaidChapter);
    }
    if status == StatusCode::FORBIDDEN && is_json {
        let body = read_limited_body(response, 8 * 1024).await?;
        let body: Value = serde_json::from_slice(&body).map_err(|_| SourceError::Parse)?;
        if body["message"]
            .as_str()
            .is_some_and(|message| message.eq_ignore_ascii_case("User is not logged in."))
        {
            return Err(SourceError::AuthRequired);
        }
        return Err(SourceError::Blocked);
    }
    let body = read_limited_body(client.check(response).await?, MAX_CONTENT_BYTES).await?;
    let body: Value = serde_json::from_slice(&body).map_err(|_| SourceError::Parse)?;
    let data = &body["data"];
    if data["restricted_view"]["is_open"].as_bool() == Some(false) || !data["bundle_id"].is_null() {
        return Err(SourceError::PaidChapter);
    }
    if data["expired_type"].as_u64() != Some(0) {
        return Err(SourceError::Blocked);
    }
    if data["id"].as_u64().map(|id| id.to_string()).as_deref() != Some(&chapter.chapter_id)
        || data["branch_id"].as_u64() != chapter.branch
    {
        return Err(SourceError::NotFound);
    }
    let (blocks, urls) = tauri::async_runtime::spawn_blocking(move || parse_content(&body["data"]))
        .await
        .map_err(|_| SourceError::Parse)??;
    let images = if urls.is_empty() {
        None
    } else {
        let key = manifest_key(&chapter)?;
        put_manifest(key.clone(), Manifest::new(chapter, urls)).await;
        Some(key)
    };
    Ok(NovelContent { blocks, images })
}

#[tauri::command]
pub async fn manga_novel_image(key: String, index: usize) -> Result<ipc::Response, SourceError> {
    let (chapter, url) = {
        let manifests = MANIFESTS.lock().await;
        let manifest = manifests
            .get(&key)
            .filter(|manifest| manifest.is_active_novel())
            .ok_or(SourceError::ExpiredPages)?;
        let result = (
            manifest.chapter.clone(),
            manifest
                .urls
                .get(index)
                .cloned()
                .ok_or(SourceError::NotFound)?,
        );
        drop(manifests);
        result
    };
    let mut mirror = url.clone();
    mirror
        .set_host(Some("v1.novelslib.me"))
        .map_err(|_| SourceError::Parse)?;
    let fetch = |url| {
        download_image(
            chapter.source,
            chapter.proxy_url.as_deref(),
            chapter.manga_lib_domain,
            url,
            None,
        )
    };
    let bytes = match fetch(mirror).await {
        Err(SourceError::NotFound) => fetch(url).await,
        result => result,
    }?;
    Ok(ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn html_preserves_structure_and_restricts_images() {
        let (blocks, urls) = parse_content(&json!({"content":
            "<h2>Title</h2><p>Text <em>emphasis</em><br>line</p><script>drop</script><img src='https://other.invalid/img.png'><img src='/uploads/ranobe/book/chapters/12/test.png'>"
        })).expect("valid chapter");
        assert_eq!(
            blocks.iter().map(|b| b.kind).collect::<Vec<_>>(),
            ["heading", "paragraph", "image"]
        );
        assert_eq!(blocks[1].children[1].kind, "italic");
        assert_eq!(urls[0].host_str(), Some("ranobelib.me"));
    }

    #[test]
    fn html_keeps_paragraphs_across_wrapper_elements() {
        let (blocks, _) = parse_content(&json!({"content":
            "<div><p>First paragraph</p><p>Second paragraph</p></div>Text <b>inline</b>"
        }))
        .expect("valid chapter");
        assert_eq!(
            blocks.iter().map(|b| b.kind).collect::<Vec<_>>(),
            ["paragraph", "paragraph", "paragraph"]
        );
        assert_eq!(blocks[2].children[1].kind, "bold");
        assert!(parse_content(&json!({"content":"<p><script>drop</script></p>"})).is_err());
    }

    #[test]
    fn prosemirror_resolves_attachment_ids_and_marks() {
        let (blocks, urls) = parse_content(&json!({
            "content":{"type":"doc","content":[
                {"type":"paragraph","content":[{"type":"text","text":"Hello","marks":[{"type":"bold"}]}]},
                {"type":"image","attrs":{"images":[{"image":"img-id"}]}}
            ]},
            "attachments":[{"name":"img-id","url":"/uploads/ranobe/book/chapters/12/a.jpg"}]
        })).expect("valid chapter");
        assert_eq!(blocks[0].children[0].kind, "bold");
        assert_eq!(blocks[1].image, Some(0));
        assert_eq!(urls.len(), 1);
    }

    #[tokio::test]
    #[ignore = "live RanobeLib API"]
    async fn live_ranobelib_opens_two_formats_and_respects_the_age_gate() {
        let input = |chapter_id: &str, branch| {
            serde_json::from_value::<ReaderChapter>(json!({
                "source": "ranobelib",
                "mangaId": "20818--lord-of-the-mysteries",
                "chapterId": chapter_id,
                "number": "1",
                "volume": "1",
                "branch": branch
            }))
            .expect("reader input")
        };
        let body = manga_novel_open(input("454494", 18695), true)
            .await
            .expect("HTML chapter");
        assert!(body.blocks.len() > 5);
        let body = manga_novel_open(input("2995035", 18696), true)
            .await
            .expect("ProseMirror chapter");
        assert!(body.blocks.len() > 5);
        assert!(body.images.is_some());
        assert!(matches!(
            manga_novel_open(input("454494", 18695), false).await,
            Err(SourceError::Blocked)
        ));
    }

    #[test]
    fn prosemirror_accepts_numeric_attachments_and_approved_direct_images() {
        let chapter = json!({
            "content":{"type":"doc","content":[
                {"type":"image","attrs":{"description":"Illustration","images":[{"image":17}]}},
                {"type":"image","attrs":{"src":"https://ranobelib.me/uploads/ranobe/book/chapters/12/b.jpg"}},
                {"type":"image","attrs":{"src":"https://other.invalid/uploads/ranobe/book/chapters/12/c.jpg"}}
            ]},
            "attachments":[{"id":17,"url":"/uploads/ranobe/book/chapters/12/a.jpg"}]
        });
        let (blocks, urls) = parse_content(&chapter).expect("valid chapter");
        assert_eq!(blocks.len(), 2);
        assert_eq!(blocks[0].text.as_deref(), Some("Illustration"));
        assert_eq!(urls[1].path(), "/uploads/ranobe/book/chapters/12/b.jpg");
    }

    #[tokio::test]
    #[ignore = "live RanobeLib image delivery"]
    async fn live_ranobelib_fetches_illustration_through_reader() {
        use tauri::ipc::{InvokeResponseBody, IpcResponse};

        let input = serde_json::from_value::<ReaderChapter>(json!({
            "source": "ranobelib",
            "mangaId": "20818--lord-of-the-mysteries",
            "chapterId": "2995035",
            "number": "1",
            "volume": "1",
            "branch": 18696
        }))
        .expect("reader input");
        let chapter = manga_novel_open(input, true)
            .await
            .expect("chapter with illustrations");
        let body = manga_novel_image(chapter.images.expect("image manifest"), 0)
            .await
            .expect("RanobeLib illustration")
            .body()
            .expect("response body");
        assert!(
            matches!(body, InvokeResponseBody::Raw(bytes) if image::guess_format(&bytes).is_ok())
        );
    }

    #[test]
    fn chapter_keys_distinguish_tomes_and_fractional_parts() {
        assert_ne!(chapter_key("1", "1.5"), chapter_key("2", "1.5"));
        assert_ne!(chapter_key("1", "1"), chapter_key("1", "1.5"));
        assert!(chapter_key("1", "").is_none());
    }
}
