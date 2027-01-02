use super::*;
use gpui::StyledImage;

const TRACK_WIDTH: f32 = 96.0;
const THUMB_WIDTH: f32 = 8.0;
const SLIM_WIDTH: f32 = 28.0;
const CLOCK_CHARACTER_WIDTH: f32 = 8.0;
const TIMELINE_HEIGHT: f32 = 26.0;
const ROW_HEIGHT: f32 = 32.0;
const SIDEBAR_WIDTH: f32 = 320.0;
const QUEUE_CARD_WIDTH: f32 = 300.0;

struct QueueDrag(PathBuf);

#[derive(Clone)]
struct QueueDragLabel {
    title: String,
    image: Option<PathBuf>,
    index: usize,
    duration: f64,
    current: bool,
    progress: f32,
}

struct ControlHint(&'static str);

impl Render for ControlHint {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .px(px(6.0))
            .py(px(2.0))
            .border_1()
            .border_color(rgb(SHADOW))
            .bg(rgb(WHITE))
            .text_color(rgb(BLACK))
            .font_family("Microsoft Sans Serif")
            .text_size(px(FONT_SIZE))
            .child(self.0)
    }
}

impl Render for QueueDragLabel {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let foreground = if self.current { WHITE } else { BLACK };
        let title = self.title.clone();
        let image = self.image.clone();
        let index = self.index + 1;
        let duration = (self.duration > 0.0).then(|| clock(self.duration as u64));
        let has_duration = duration.is_some();
        div()
            .relative()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .p(px(6.0))
            .w(px(QUEUE_CARD_WIDTH))
            .bg(rgb(if self.current { NAVY } else { WHITE }))
            .text_color(rgb(foreground))
            .text_size(px(12.0))
            .child(if self.current {
                bevel(BEVEL_LIGHT, SHADOW, 2.0)
            } else {
                bevel(SHADOW, BEVEL_LIGHT, 2.0)
            })
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(6.0))
                    .child(icon("GripVertical", 16.0, foreground))
                    .child(
                        div()
                            .relative()
                            .w(px(112.0))
                            .h(px(64.0))
                            .flex_shrink_0()
                            .flex()
                            .items_center()
                            .justify_center()
                            .bg(rgb(WHITE))
                            .overflow_hidden()
                            .child(bevel(SHADOW, BEVEL_LIGHT, 2.0))
                            .when_some(image, |thumbnail, image| {
                                thumbnail.child(
                                    gpui::img(image)
                                        .absolute()
                                        .inset(px(2.0))
                                        .size_full()
                                        .object_fit(gpui::ObjectFit::Cover),
                                )
                            })
                            .when(!has_duration && !self.current, |thumbnail| {
                                thumbnail.child(icon("ListVideo", 16.0, SHADOW))
                            })
                            .when(self.current, |thumbnail| {
                                thumbnail.child(
                                    div()
                                        .absolute()
                                        .inset(px(2.0))
                                        .bg(rgb(0x000000).opacity(0.45))
                                        .flex()
                                        .items_center()
                                        .justify_center()
                                        .child(icon("Play", 24.0, WHITE)),
                                )
                            })
                            .child(
                                div()
                                    .absolute()
                                    .top(px(2.0))
                                    .left(px(2.0))
                                    .px(px(4.0))
                                    .bg(rgb(SURFACE))
                                    .text_color(rgb(BLACK))
                                    .child(index.to_string()),
                            )
                            .when_some(duration, |thumbnail, duration| {
                                thumbnail.child(
                                    div()
                                        .absolute()
                                        .bottom(px(2.0))
                                        .right(px(2.0))
                                        .px(px(4.0))
                                        .bg(rgb(BLACK).opacity(0.7))
                                        .text_color(rgb(WHITE))
                                        .child(duration),
                                )
                            }),
                    )
                    .child(
                        div()
                            .min_w_0()
                            .flex_1()
                            .flex()
                            .flex_col()
                            .gap(px(2.0))
                            .child(
                                div()
                                    .truncate()
                                    .when(self.current, |title| {
                                        title.font_weight(gpui::FontWeight::BOLD)
                                    })
                                    .child(title),
                            )
                            .when(has_duration, |entry| {
                                entry.child(
                                    div()
                                        .text_color(rgb(if self.current { WHITE } else { SHADOW }))
                                        .when(self.current, |meta| meta.opacity(0.8))
                                        .child(clock(self.duration as u64)),
                                )
                            }),
                    ),
            )
            .when(self.progress > 0.0, |card| {
                card.child(
                    div()
                        .relative()
                        .h(px(6.0))
                        .w_full()
                        .bg(rgb(WHITE))
                        .overflow_hidden()
                        .child(bevel(SHADOW, BEVEL_LIGHT, 2.0))
                        .child(
                            div().absolute().inset(px(2.0)).child(
                                div()
                                    .h_full()
                                    .w(gpui::relative(self.progress.clamp(0.0, 1.0)))
                                    .bg(rgb(HIGHLIGHT)),
                            ),
                        ),
                )
            })
    }
}

pub(super) fn icon(name: &'static str, size: f32, color: u32) -> gpui::Svg {
    gpui::svg()
        .path(name)
        .size(px(size))
        .flex_shrink_0()
        .text_color(rgb(color))
}

pub(super) fn bevel(near: u32, far: u32, thickness: f32) -> Div {
    let line = || div().absolute();
    let thickness = px(thickness);
    div()
        .absolute()
        .inset_0()
        .child(line().left_0().top_0().right_0().h(thickness).bg(rgb(near)))
        .child(
            line()
                .left_0()
                .top_0()
                .bottom_0()
                .w(thickness)
                .bg(rgb(near)),
        )
        .child(
            line()
                .left_0()
                .bottom_0()
                .right_0()
                .h(thickness)
                .bg(rgb(far)),
        )
        .child(
            line()
                .right_0()
                .top_0()
                .bottom_0()
                .w(thickness)
                .bg(rgb(far)),
        )
}

fn thumb_left(width: Pixels, progress: f32) -> Pixels {
    let thumb = px(THUMB_WIDTH);
    (width * progress - thumb / 2.0).clamp(px(0.0), (width - thumb).max(px(0.0)))
}

#[derive(Clone, Copy)]
pub(super) struct Rail {
    left: Pixels,
    width: Pixels,
}

impl Rail {
    fn from_bounds(bounds: gpui::Bounds<Pixels>) -> Option<Self> {
        (bounds.size.width > px(0.0)).then_some(Self {
            left: bounds.origin.x,
            width: bounds.size.width,
        })
    }

    pub(super) fn fraction(self, x: Pixels) -> f64 {
        (f64::from(x - self.left) / f64::from(self.width)).clamp(0.0, 1.0)
    }

    fn volume_at(self, x: Pixels) -> f64 {
        let last_pixel = (self.width - px(1.0)).max(px(1.0));
        (100.0 * f64::from(x - self.left) / f64::from(last_pixel))
            .round()
            .clamp(0.0, 100.0)
    }
}

fn measured_rail(track: gpui::Stateful<Div>, measured: Rc<Cell<Option<Rail>>>) -> Div {
    div()
        .on_children_prepainted(move |children, _, _| {
            measured.set(children.first().copied().and_then(Rail::from_bounds));
        })
        .child(track.size_full())
}

fn rail_thumb(width: Pixels, progress: f32) -> Div {
    div()
        .absolute()
        .left(thumb_left(width, progress))
        .top(px(2.0))
        .bottom(px(2.0))
        .w(px(THUMB_WIDTH))
        .bg(rgb(SURFACE))
        .child(bevel(BEVEL_LIGHT, SHADOW, 2.0))
}

fn button(
    id: &'static str,
    label: &'static str,
    glyph: &'static str,
    size: f32,
    disabled: bool,
) -> gpui::Stateful<Div> {
    transport_button(id, label, glyph, size, disabled, false)
        .tooltip(move |_, cx| cx.new(|_| ControlHint(label)).into())
}

fn header_button(
    id: &'static str,
    label: &'static str,
    hint: &'static str,
    glyph: &'static str,
    icon_size: f32,
) -> gpui::Stateful<Div> {
    div()
        .id(id)
        .group(id)
        .size(px(16.0))
        .flex_shrink_0()
        .flex()
        .justify_center()
        .items_center()
        .bg(rgb(SURFACE))
        .relative()
        .text_color(rgb(BLACK))
        .role(gpui::Role::Button)
        .accessibility_id(id)
        .aria_label(label)
        .occlude()
        .focusable()
        .tab_stop(true)
        .cursor_pointer()
        .hover(|style| style.bg(rgb(RAISED)))
        .focus_visible(|style| style.bg(rgb(RAISED)))
        .child(
            bevel(BEVEL_LIGHT, SHADOW, 2.0)
                .id("raised-bevel")
                .group_active(id, |style| style.invisible()),
        )
        .child(
            bevel(SHADOW, BEVEL_LIGHT, 2.0)
                .id("pressed-bevel")
                .invisible()
                .group_active(id, |style| style.visible()),
        )
        .child(
            icon(glyph, icon_size, BLACK)
                .id("glyph")
                .group_active(id, |style| style.ml(px(2.0)).mt(px(2.0))),
        )
        .tooltip(move |_, cx| cx.new(|_| ControlHint(hint)).into())
}

fn transport_button(
    id: &'static str,
    label: &'static str,
    glyph: &'static str,
    size: f32,
    disabled: bool,
    selected: bool,
) -> gpui::Stateful<Div> {
    let color = if disabled {
        SHADOW
    } else if selected {
        WHITE
    } else {
        BLACK
    };
    let bevel_width = if size <= 18.0 { 1.0 } else { 2.0 };
    div()
        .id(id)
        .group(id)
        .size(px(size))
        .flex_shrink_0()
        .flex()
        .justify_center()
        .items_center()
        .bg(rgb(if selected { NAVY } else { SURFACE }))
        .relative()
        .text_color(rgb(if disabled { SHADOW } else { BLACK }))
        .role(gpui::Role::Button)
        .accessibility_id(id)
        .aria_label(label)
        .when(disabled, |button| {
            button.a11y_synthetic_children(|builder| {
                builder.parent_node().set_disabled();
            })
        })
        .when(!disabled, |button| {
            button
                .focusable()
                .tab_stop(true)
                .cursor_pointer()
                .hover(|style| style.bg(rgb(if selected { HIGHLIGHT } else { RAISED })))
                .focus_visible(|style| style.bg(rgb(if selected { HIGHLIGHT } else { RAISED })))
        })
        .when(disabled, |button| {
            button
                .cursor_not_allowed()
                .child(bevel(SHADOW, BEVEL_LIGHT, bevel_width))
        })
        .when(!disabled, |button| {
            button
                .child(
                    bevel(BEVEL_LIGHT, SHADOW, bevel_width)
                        .id("raised-bevel")
                        .group_active(id, |style| style.invisible()),
                )
                .child(
                    bevel(SHADOW, BEVEL_LIGHT, bevel_width)
                        .id("pressed-bevel")
                        .invisible()
                        .group_active(id, |style| style.visible()),
                )
        })
        .child(
            icon(glyph, if size <= 18.0 { 12.0 } else { 14.0 }, color)
                .id("glyph")
                .when(!disabled, |icon| {
                    icon.group_active(id, |style| style.ml(px(2.0)).mt(px(2.0)))
                }),
        )
}

fn group() -> Div {
    div()
        .flex()
        .items_center()
        .gap(px(4.0))
        .pr(px(5.0))
        .border_r_2()
        .border_color(rgb(SHADOW))
}

fn checkbox(id: &'static str, label: &'static str, checked: bool) -> gpui::Stateful<Div> {
    div()
        .id(id)
        .role(gpui::Role::CheckBox)
        .accessibility_id(id)
        .aria_label(label)
        .aria_toggled(if checked {
            gpui::Toggled::True
        } else {
            gpui::Toggled::False
        })
        .size(px(16.0))
        .flex_shrink_0()
        .relative()
        .flex()
        .items_center()
        .justify_center()
        .bg(rgb(WHITE))
        .focusable()
        .tab_stop(true)
        .cursor_pointer()
        .focus_visible(|style| style.bg(rgb(RAISED)))
        .child(bevel(SHADOW, BEVEL_LIGHT, 2.0))
        .when(checked, |control| control.child(icon("Check", 12.0, BLACK)))
}

impl Player {
    pub(super) fn video_inset(&self, window: &Window) -> Pixels {
        if self.view == ViewMode::Normal && !self.cinema && !window.is_fullscreen() {
            px(6.0)
        } else {
            px(0.0)
        }
    }

    pub(super) fn video_frame(&self, window: &Window) -> Option<Div> {
        (self.video_inset(window) > px(0.0)).then(|| {
            div()
                .absolute()
                .left_0()
                .right_0()
                .top(px(self.top(window)))
                .bottom(px(self.bottom(window)))
                .bg(rgb(SURFACE))
                .child(div().absolute().inset(px(4.0)).bg(rgb(BLACK)).child(bevel(
                    BEVEL_LIGHT,
                    SHADOW,
                    2.0,
                )))
        })
    }

    pub(super) fn refresh_playing_timeline(
        &self,
        state: &PlaybackState,
        position: f64,
        hidden: bool,
        window: &Window,
    ) {
        if hidden || self.view == ViewMode::Minimal || state.phase != PlaybackPhase::Ready {
            return;
        }
        let now = Instant::now();
        let playing = state
            .seek_window()
            .is_some_and(|range| position < range.end)
            && self.drag.is_none()
            && state.paused == Some(false)
            && !state.seeking
            && !state.buffering
            && !state.eof
            && state.position.is_some_and(|sample| {
                now.saturating_duration_since(sample.observed_at) < Duration::from_millis(250)
            });
        if playing {
            window.request_animation_frame();
        }
    }

    pub(super) fn top(&self, _: &Window) -> f32 {
        if self.view == ViewMode::Normal {
            HEADER_HEIGHT
        } else {
            0.0
        }
    }

    pub(super) fn bottom(&self, window: &Window) -> f32 {
        match self.view {
            ViewMode::Minimal => 0.0,
            ViewMode::Compact => ROW_HEIGHT,
            ViewMode::Normal => {
                let single_row_width = if self.network { 590.0 } else { 500.0 };
                let rows = if window.viewport_size().width < px(single_row_width) {
                    2.0
                } else {
                    1.0
                };
                TIMELINE_HEIGHT + ROW_HEIGHT * rows
            }
        }
    }

    pub(super) fn video_right(&self, window: &Window) -> f32 {
        if self.playlist {
            f32::from(window.viewport_size().width / 2.0).min(SIDEBAR_WIDTH)
        } else {
            0.0
        }
    }

    pub(super) fn header(&self, window: &Window, cx: &Context<Self>) -> Div {
        let cinema_hint = if self.cinema {
            "Выйти из кинорежима"
        } else {
            "Кинорежим"
        };
        div()
            .absolute()
            .top_0()
            .left_0()
            .right_0()
            .h(px(HEADER_HEIGHT))
            .px(px(4.0))
            .flex()
            .items_center()
            .justify_between()
            .gap(px(4.0))
            .bg(rgb(NAVY))
            .text_color(rgb(WHITE))
            .window_control_area(gpui::WindowControlArea::Drag)
            .child(
                div()
                    .min_w_0()
                    .flex_1()
                    .font_weight(gpui::FontWeight::BOLD)
                    .truncate()
                    .child(self.title.clone()),
            )
            .child(
                header_button(
                    "header-settings",
                    "Настройки",
                    "Настройки",
                    "Settings",
                    12.0,
                )
                .on_click(cx.listener(|this, _, window, cx| {
                    this.activate(Action::Panel(Panel::Settings), window, cx)
                })),
            )
            .child(
                header_button(
                    "header-cinema",
                    "Кинорежим",
                    cinema_hint,
                    if self.cinema {
                        "Minimize2"
                    } else {
                        "Maximize2"
                    },
                    12.0,
                )
                .on_click(cx.listener(|this, _, window, cx| {
                    this.root_focus.focus(window, cx);
                    this.activate(Action::Cinema, window, cx);
                })),
            )
            .child(
                header_button(
                    "header-fullscreen",
                    "Полный экран",
                    "Полный экран",
                    if window.is_fullscreen() {
                        "Minimize"
                    } else {
                        "Maximize"
                    },
                    12.0,
                )
                .on_click(
                    cx.listener(|this, _, window, cx| {
                        this.activate(Action::Fullscreen, window, cx)
                    }),
                ),
            )
            .child(
                header_button("header-close", "Закрыть", "Закрыть", "X", 14.0).on_click(
                    cx.listener(|this, _, window, cx| {
                        this.activate(Action::Close, window, cx);
                    }),
                ),
            )
    }

    pub(super) fn lifecycle_status(
        &self,
        title: &'static str,
        detail: Option<String>,
        actions: &[(&'static str, &'static str, Action)],
        window: &Window,
        cx: &Context<Self>,
    ) -> gpui::Stateful<Div> {
        let description = detail.clone().unwrap_or_default();
        let inset = self.video_inset(window);
        div()
            .id("lifecycle-status")
            .role(gpui::Role::Group)
            .aria_label(title)
            .when(!description.is_empty(), |element| {
                element.aria_description(description)
            })
            .absolute()
            .top(px(self.top(window)) + inset)
            .bottom(px(self.bottom(window)) + inset)
            .left(inset)
            .right(px(self.video_right(window)) + inset)
            .bg(rgb(BLACK))
            .text_color(rgb(WHITE))
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .gap(px(8.0))
            .px(px(20.0))
            .text_center()
            .child(div().font_weight(gpui::FontWeight::BOLD).child(title))
            .when_some(detail, |element, detail| element.child(detail))
            .child(
                div().flex().gap(px(4.0)).children(
                    actions
                        .iter()
                        .copied()
                        .chain([("lifecycle-close", "Закрыть", Action::Close)])
                        .map(|(id, label, action)| {
                            div()
                                .id(id)
                                .role(gpui::Role::Button)
                                .accessibility_id(id)
                                .relative()
                                .px(px(12.0))
                                .py(px(4.0))
                                .bg(rgb(SURFACE))
                                .text_color(rgb(BLACK))
                                .focusable()
                                .tab_stop(true)
                                .cursor_pointer()
                                .aria_label(label)
                                .hover(|style| style.bg(rgb(RAISED)))
                                .focus_visible(|style| style.bg(rgb(RAISED)))
                                .child(bevel(BEVEL_LIGHT, BEVEL_DARK, 1.0))
                                .child(label)
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.activate(action, window, cx);
                                }))
                        }),
                ),
            )
    }

    fn timeline(
        &self,
        state: &PlaybackState,
        position: f64,
        window: &Window,
        cx: &Context<Self>,
    ) -> Div {
        let compact = self.view == ViewMode::Compact;
        let leading = if compact { SLIM_WIDTH } else { 0.0 };
        let range = state
            .seek_window()
            .filter(|_| state.phase == PlaybackPhase::Ready);
        let start = range.map_or(0.0, |span| span.start);
        let total = range.map_or(0.0, |span| span.end - span.start);
        let duration_text = clock(total as u64);
        let clock_slots = if state.live {
            duration_text.len() + "- · LIVE".chars().count()
        } else {
            duration_text.len() * 2 + " / ".len()
        };
        let clock_width = clock_slots as f32 * CLOCK_CHARACTER_WIDTH;
        let left = 4.0 + clock_width + 4.0 + leading;
        let width = (window.viewport_size().width - px(left + 4.0)).max(px(2.0));
        let progress = range.map_or(0.0, |span| {
            ((position - span.start) / (span.end - span.start)).clamp(0.0, 1.0) as f32
        });
        let buffered =
            state
                .position
                .zip(state.buffered_ahead_seconds)
                .and_then(|(sample, ahead)| {
                    (total > 0.0).then(|| {
                        let start_fraction =
                            ((sample.seconds - start) / total).clamp(0.0, 1.0) as f32;
                        let end = ((sample.seconds + ahead - start) / total).clamp(0.0, 1.0) as f32;
                        div()
                            .absolute()
                            .top_0()
                            .bottom_0()
                            .left(width * start_fraction)
                            .w(width * (end - start_fraction))
                            .bg(rgb(SURFACE))
                            .border_b_2()
                            .border_color(rgb(SHADOW))
                    })
                });
        let label = if state.live {
            let behind = range.map_or(0.0, |span| span.end - position);
            if behind >= 1.0 {
                format!("-{} · LIVE", clock(behind as u64))
            } else {
                "LIVE".into()
            }
        } else if self.remaining && total > 0.0 {
            format!("-{}", clock((total - position) as u64))
        } else {
            format!("{} / {duration_text}", clock(position as u64))
        };
        let clock_label = div()
            .id("playback-clock")
            .role(gpui::Role::Button)
            .accessibility_id("playback-clock")
            .w(px(clock_width))
            .flex_shrink_0()
            .whitespace_nowrap()
            .text_right()
            .cursor_pointer()
            .focusable()
            .tab_stop(true)
            .aria_label(format!(
                "{label} · Переключить прошедшее / оставшееся время"
            ))
            .child(label)
            .on_click(cx.listener(|this, _, _, cx| {
                this.remaining = !this.remaining;
                cx.notify();
            }));

        let chapters = state
            .media_info
            .iter()
            .flat_map(|info| &info.chapters)
            .filter(|chapter| !state.live && chapter.time > 0.0 && chapter.time < total)
            .map(|chapter| {
                div()
                    .absolute()
                    .top_0()
                    .bottom_0()
                    .left(width * (chapter.time / total) as f32)
                    .w(px(2.0))
                    .bg(rgb(SHADOW))
            });
        let measured = Rc::new(Cell::new(None::<Rail>));
        let hover_geometry = measured.clone();
        let enter_geometry = measured.clone();
        let track = div()
            .id("playback-timeline")
            .track_focus(&self.timeline_focus)
            .tab_stop(range.is_some())
            .aria_label(if state.live {
                "Перемотка в окне прямого эфира"
            } else {
                "Позиция воспроизведения"
            })
            .when_some(range, |track, range| {
                let position = position.clamp(range.start, range.end);
                let entity = cx.entity().downgrade();
                let set_entity = entity.clone();
                let inc_entity = entity.clone();
                let dec_entity = entity;
                track
                    .role(gpui::Role::Slider)
                    .accessibility_id("playback-timeline")
                    .aria_numeric_value(position)
                    .aria_min_numeric_value(range.start)
                    .aria_max_numeric_value(range.end)
                    .aria_numeric_value_step(5.0)
                    .aria_description(format!(
                        "{} / {}",
                        clock(position as u64),
                        clock((range.end - range.start) as u64)
                    ))
                    .on_a11y_action(gpui::AccessibleAction::SetValue, move |data, _, app| {
                        if let Some(gpui::accesskit::ActionData::NumericValue(value)) = data {
                            let _ = set_entity.update(app, |this, cx| {
                                this.finish_seek(value.clamp(range.start, range.end), cx);
                            });
                        }
                    })
                    .on_a11y_action(gpui::AccessibleAction::Increment, move |_, _, app| {
                        let _ = inc_entity.update(app, |this, cx| {
                            this.finish_seek((position + 5.0).clamp(range.start, range.end), cx);
                        });
                    })
                    .on_a11y_action(gpui::AccessibleAction::Decrement, move |_, _, app| {
                        let _ = dec_entity.update(app, |this, cx| {
                            this.finish_seek((position - 5.0).clamp(range.start, range.end), cx);
                        });
                    })
            })
            .relative()
            .when(range.is_some(), |track| track.cursor_pointer())
            .bg(rgb(WHITE))
            .children(buffered)
            .child(
                div()
                    .absolute()
                    .top_0()
                    .bottom_0()
                    .left_0()
                    .w(width * progress)
                    .bg(rgb(NAVY)),
            )
            .children(chapters)
            .child(bevel(
                if window.last_input_was_keyboard() && self.timeline_focus.is_focused(window) {
                    HIGHLIGHT
                } else {
                    SHADOW
                },
                BEVEL_LIGHT,
                2.0,
            ))
            .on_mouse_move(
                cx.listener(move |this, event: &gpui::MouseMoveEvent, window, cx| {
                    if let (Some(range), Some(rail)) = (range, hover_geometry.get()) {
                        this.timeline_hover(
                            event.position.x,
                            f32::from(rail.left),
                            rail.width,
                            range,
                            window,
                            cx,
                        );
                    }
                }),
            )
            .on_hover(cx.listener(move |this, hovered: &bool, window, cx| {
                if *hovered {
                    if let (Some(range), Some(rail)) = (range, enter_geometry.get()) {
                        this.timeline_hover(
                            window.mouse_position().x,
                            f32::from(rail.left),
                            rail.width,
                            range,
                            window,
                            cx,
                        );
                    }
                } else if this.timeline_preview.get_mut().cancel() {
                    cx.notify();
                }
            }))
            .when(total > 0.0, |track| {
                track.child(rail_thumb(width, progress))
            });
        let input = measured.clone();
        let chapter_info = if state.live {
            None
        } else {
            state.media_info.clone()
        };
        let track = track.on_mouse_down(
            MouseButton::Left,
            cx.listener(move |this, event: &gpui::MouseDownEvent, window, cx| {
                let Some(range) = range else { return };
                let Some(rail) = input.get() else { return };
                cx.stop_propagation();
                this.timeline_focus.focus(window, cx);
                let position = position.clamp(range.start, range.end);
                let mut drag = Drag {
                    rail,
                    range,
                    media_info: chapter_info.clone(),
                    seconds: position,
                    preview: None,
                };
                drag.seconds = drag.at(event.position.x, window.modifiers().control);
                this.drag = Some(drag);
                this.menu = None;
                cx.notify();
            }),
        );
        div()
            .h(px(if compact { ROW_HEIGHT } else { TIMELINE_HEIGHT }))
            .px(px(4.0))
            .flex()
            .items_center()
            .gap(px(4.0))
            .text_size(px(12.0))
            .when(compact, |row| {
                row.child(
                    button(
                        "compact-play",
                        "Воспроизведение / пауза",
                        if state.paused == Some(true) {
                            "Play"
                        } else {
                            "Pause"
                        },
                        24.0,
                        total <= 0.0,
                    )
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.activate(Action::Playback, window, cx)
                    })),
                )
            })
            .child(clock_label)
            .child(
                measured_rail(track, measured)
                    .flex_1()
                    .min_w_0()
                    .h(px(16.0)),
            )
    }

    fn transport(
        &self,
        state: &PlaybackState,
        position: f64,
        total: f64,
        window: &Window,
        cx: &Context<Self>,
    ) -> Div {
        let ready = state.phase == PlaybackPhase::Ready;
        let pause = state.paused != Some(false);
        let chapters = state
            .media_info
            .as_ref()
            .map(|info| info.chapters.as_slice())
            .unwrap_or_default();
        let chapter_position = self.chapter_position(position);
        let chapter_target = |next| {
            if next {
                chapters
                    .iter()
                    .find(|chapter| chapter.time > chapter_position + 0.05)
            } else {
                chapters
                    .iter()
                    .rev()
                    .find(|chapter| chapter.time < chapter_position - 0.5)
            }
            .map(|chapter| chapter.time)
        };
        let previous = chapter_target(false);
        let next = chapter_target(true);
        let queue_navigation = self.queue.files.len() > 1
            || self
                .catalog_episodes()
                .is_some_and(|episodes| episodes.labels.len() > 1);
        let neighbor_button = |next| {
            let target = self.neighbor(next);
            let (id, label, glyph) = if next {
                ("next-episode", "Следующий эпизод", "SkipForward")
            } else {
                ("previous-episode", "Предыдущий эпизод", "SkipBack")
            };
            transport_button(id, label, glyph, 24.0, target.is_none(), false)
                .on_hover(cx.listener(move |this, hovered: &bool, window, cx| {
                    this.hover_neighbor(next, *hovered, window, cx);
                }))
                .on_click(cx.listener(move |this, _, window, cx| {
                    if let Some(target) = target {
                        this.activate(Action::Episode(target), window, cx);
                    }
                }))
        };
        let chapter_button = |id, label, icon, target| {
            button(id, label, icon, 24.0, target == None).on_click(cx.listener(
                move |this, _, _, cx| {
                    if let Some(target) = target {
                        this.seek_chapter(target, cx);
                    }
                },
            ))
        };
        let mut row = div()
            .flex()
            .flex_wrap()
            .items_center()
            .gap(px(4.0))
            .px(px(4.0))
            .py(px(4.0))
            .child(
                group()
                    .w(px(60.0))
                    .child(
                        button("play", "Воспроизвести", "Play", 24.0, !ready || !pause).on_click(
                            cx.listener(|this, _, window, cx| {
                                if this.session.state().paused == Some(true) {
                                    this.send(Command::SetPaused(false));
                                    this.root_focus.focus(window, cx);
                                }
                            }),
                        ),
                    )
                    .child(
                        button("pause", "Пауза", "Pause", 24.0, !ready || pause).on_click(
                            cx.listener(|this, _, window, cx| {
                                if this.session.state().paused == Some(false) {
                                    this.send(Command::SetPaused(true));
                                    this.root_focus.focus(window, cx);
                                }
                            }),
                        ),
                    ),
            )
            .child(
                group()
                    .w(px(60.0))
                    .child(
                        button(
                            "back",
                            "Назад на 5 секунд",
                            "ChevronsLeft",
                            24.0,
                            position <= 0.0,
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            if position > 0.0 {
                                this.finish_seek((position - 5.0).max(0.0), cx);
                            }
                        })),
                    )
                    .child(
                        button(
                            "forward",
                            "Вперёд на 5 секунд",
                            "ChevronsRight",
                            24.0,
                            position >= total || state.eof,
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            if position < total {
                                this.finish_seek((position + 5.0).min(total), cx);
                            }
                        })),
                    ),
            )
            .when(!queue_navigation && !self.network, |row| {
                row.child(
                    group()
                        .px(px(4.0))
                        .child(chapter_button(
                            "previous-chapter",
                            "Предыдущая глава",
                            "SkipBack",
                            previous,
                        ))
                        .child(chapter_button(
                            "next-chapter",
                            "Следующая глава",
                            "SkipForward",
                            next,
                        )),
                )
            })
            .when(queue_navigation, |row| {
                row.child(
                    group()
                        .px(px(4.0))
                        .child(neighbor_button(false))
                        .child(neighbor_button(true)),
                )
            });
        row = row.when(!self.network || self.catalog_episodes().is_some(), |row| {
            row.child(
                group().px(px(4.0)).child(
                    transport_button(
                        "playlist",
                        "Плейлист",
                        "ListVideo",
                        24.0,
                        false,
                        self.playlist,
                    )
                    .aria_toggled(if self.playlist {
                        gpui::Toggled::True
                    } else {
                        gpui::Toggled::False
                    })
                    .tooltip(|_, cx| cx.new(|_| ControlHint("Плейлист")).into())
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.activate(Action::Playlist, window, cx)
                    })),
                ),
            )
        });
        if self.network {
            row = row.child(
                group().child(
                    button(
                        "stream-statistics",
                        "Статистика потока",
                        "Gauge",
                        24.0,
                        false,
                    )
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.activate(Action::Panel(Panel::StreamStatistics), window, cx);
                    })),
                ),
            );
        }
        row.child(self.volume(state, window, cx).ml_auto())
    }

    pub(super) fn episode_hover_preview(&self, window: &Window) -> Option<Div> {
        let (next, x) = self.neighbor_preview?;
        if self.menu.is_some() || self.panel.is_some() || self.view != ViewMode::Normal {
            return None;
        }
        let index = self.neighbor(next)?;
        let path = self.queue.files.get(index)?;
        let art = self.queue.cards.get(path).and_then(Option::as_ref);
        let width = px(128.0);
        let max_x = (window.viewport_size().width - width).max(px(0.0));
        Some(
            div()
                .absolute()
                .left((x - width / 2.0).clamp(px(0.0), max_x))
                .bottom(px(self.bottom(window) + 4.0))
                .w(width)
                .p(px(4.0))
                .bg(rgb(SURFACE))
                .border_1()
                .border_color(rgb(SHADOW))
                .text_color(rgb(BLACK))
                .text_size(px(12.0))
                .child(
                    div()
                        .h(px(64.0))
                        .w_full()
                        .bg(rgb(WHITE))
                        .flex()
                        .items_center()
                        .justify_center()
                        .when_some(art, |body, card| {
                            body.child(
                                gpui::img(card.image.clone())
                                    .size_full()
                                    .object_fit(gpui::ObjectFit::Cover),
                            )
                        })
                        .when(art.is_none(), |body| {
                            body.child(icon("ListVideo", 16.0, SHADOW))
                        }),
                )
                .child(div().truncate().child(self.queue.title(path)))
                .when_some(art.filter(|card| card.duration > 0.0), |card, art| {
                    card.child(
                        div()
                            .text_color(rgb(SHADOW))
                            .child(clock(art.duration as u64)),
                    )
                }),
        )
    }

    pub(super) fn chapter_skip_button(&self, window: &Window, cx: &Context<Self>) -> Option<Div> {
        let prompt = self.chapter_prompt.as_ref()?;
        if self.menu.is_some()
            || self.panel.is_some()
            || self.view != ViewMode::Normal
            || prompt.shown.elapsed() >= Duration::from_secs(8)
        {
            return None;
        }
        let action = prompt
            .offer_next
            .then(|| self.neighbor(true))
            .flatten()
            .map_or_else(
                || match prompt.source {
                    SkipSource::Chapter(_) => Action::SeekChapter(prompt.end),
                    SkipSource::Provider(..) | SkipSource::Detected(..) => Action::Seek(prompt.end),
                },
                Action::Episode,
            );
        let source = prompt.source;
        let shown = prompt.shown;
        let label = match (action, source) {
            (Action::Episode(_), _) => "Следующий эпизод",
            (_, SkipSource::Provider(_, crate::SectionKind::Opening))
            | (_, SkipSource::Detected(_, crate::SectionKind::Opening)) => "Пропустить опенинг",
            (_, SkipSource::Provider(_, crate::SectionKind::Ending))
            | (_, SkipSource::Detected(_, crate::SectionKind::Ending)) => "Пропустить эндинг",
            (_, SkipSource::Provider(_, crate::SectionKind::Intro))
            | (_, SkipSource::Detected(_, crate::SectionKind::Intro)) => "Пропустить вступление",
            _ => "Пропустить главу",
        };
        Some(
            div()
                .absolute()
                .right(px(self.video_right(window) + 4.0))
                .bottom(px(self.bottom(window) + 4.0))
                .child(
                    button("skip-chapter", label, "SkipForward", 26.0, false)
                        .w_auto()
                        .px(px(8.0))
                        .gap(px(4.0))
                        .child(label)
                        .on_mouse_down(
                            gpui::MouseButton::Left,
                            cx.listener(|this, _, _, cx| {
                                this.video_press = None;
                                cx.stop_propagation();
                            }),
                        )
                        .on_click(cx.listener(move |this, _, window, cx| {
                            if this.skip_prompt_is_current(source, shown) {
                                this.activate(action, window, cx);
                            }
                        })),
                ),
        )
    }

    fn select(
        &self,
        id: &'static str,
        label: &'static str,
        text: String,
        root: usize,
        cx: &Context<Self>,
    ) -> Div {
        let geometry = Rc::new(Cell::new(None::<gpui::Bounds<Pixels>>));
        let click_bounds = geometry.clone();
        let key_bounds = geometry.clone();
        let expand_bounds = geometry.clone();
        let expand_entity = cx.entity().downgrade();
        let collapse_entity = expand_entity.clone();
        let trigger = div()
            .id(id)
            .role(gpui::Role::ComboBox)
            .accessibility_id(id)
            .aria_label(label)
            .aria_value(text.clone())
            .aria_expanded(self.select_is_open(id))
            .relative()
            .h(px(26.0))
            .px(px(6.0))
            .flex()
            .items_center()
            .gap(px(4.0))
            .bg(rgb(WHITE))
            .text_size(px(12.0))
            .cursor_pointer()
            .focusable()
            .tab_stop(true)
            .focus_visible(|style| style.bg(rgb(RAISED)))
            .w_full()
            .min_w_0()
            .child(bevel(SHADOW, BEVEL_LIGHT, 2.0))
            .child(div().flex_1().min_w_0().truncate().child(text))
            .child(
                div()
                    .relative()
                    .size(px(16.0))
                    .flex_shrink_0()
                    .flex()
                    .items_center()
                    .justify_center()
                    .bg(rgb(SURFACE))
                    .child(bevel(BEVEL_LIGHT, SHADOW, 2.0))
                    .child(icon("ChevronDown", 10.0, BLACK)),
            )
            .on_click(cx.listener(move |this, _, window, cx| {
                cx.stop_propagation();
                if this.select_is_open(id) {
                    this.close_select(id, cx);
                } else if let Some(bounds) = click_bounds.get() {
                    this.open_select(root, SelectTrigger { id, label, bounds }, window, cx);
                }
            }))
            .on_key_down(
                cx.listener(move |this, event: &gpui::KeyDownEvent, window, cx| {
                    if !this.select_is_open(id)
                        && matches!(event.keystroke.key.as_str(), "up" | "down")
                        && let Some(bounds) = key_bounds.get()
                    {
                        this.open_select(root, SelectTrigger { id, label, bounds }, window, cx);
                        window.prevent_default();
                        cx.stop_propagation();
                    }
                }),
            )
            .on_a11y_action(gpui::AccessibleAction::Expand, move |_, window, cx| {
                if let Some(bounds) = expand_bounds.get() {
                    let _ = expand_entity.update(cx, |this, cx| {
                        this.open_select(root, SelectTrigger { id, label, bounds }, window, cx);
                    });
                }
            })
            .on_a11y_action(gpui::AccessibleAction::Collapse, move |_, _, cx| {
                let _ = collapse_entity.update(cx, |this, cx| this.close_select(id, cx));
            });
        div()
            .w(gpui::relative(0.7))
            .min_w_0()
            .on_children_prepainted(move |children, _, _| geometry.set(children.first().copied()))
            .child(trigger)
    }

    fn volume(&self, state: &PlaybackState, window: &Window, cx: &Context<Self>) -> Div {
        let entity = cx.entity().downgrade();
        let set_entity = entity.clone();
        let inc_entity = entity.clone();
        let dec_entity = entity;
        let measured = Rc::new(Cell::new(None::<Rail>));
        let input = measured.clone();
        let muted = state.muted == Some(true);
        let display = self.volume_display(state);
        let progress = (display / 100.0).clamp(0.0, 1.0) as f32;
        let glyph = if display == 0.0 {
            "VolumeX"
        } else if display < 33.0 {
            "Volume"
        } else if display < 67.0 {
            "Volume1"
        } else {
            "Volume2"
        };
        div()
            .h(px(24.0))
            .px(px(4.0))
            .flex()
            .items_center()
            .gap(px(4.0))
            .border_l_2()
            .border_color(rgb(SHADOW))
            .child(
                div()
                    .w(px(24.0))
                    .text_right()
                    .text_size(px(12.0))
                    .child(format!("{display:.0}")),
            )
            .child(
                button(
                    "mute",
                    if muted {
                        "Включить звук"
                    } else {
                        "Выключить звук"
                    },
                    glyph,
                    24.0,
                    false,
                )
                .on_click(cx.listener(|this, _, _, _| {
                    this.send(Command::ToggleMute);
                })),
            )
            .child(
                measured_rail(
                    div()
                        .id("volume")
                        .role(gpui::Role::Slider)
                        .accessibility_id("volume")
                        .aria_label("Громкость")
                        .aria_numeric_value(display)
                        .aria_min_numeric_value(0.0)
                        .aria_max_numeric_value(100.0)
                        .aria_numeric_value_step(5.0)
                        .aria_description(format!("{display:.0}%"))
                        .relative()
                        .track_focus(&self.volume_focus)
                        .tab_stop(true)
                        .bg(rgb(WHITE))
                        .cursor_pointer()
                        .child(
                            div()
                                .absolute()
                                .top_0()
                                .bottom_0()
                                .left_0()
                                .w(px(TRACK_WIDTH * progress))
                                .bg(rgb(HIGHLIGHT)),
                        )
                        .child(bevel(
                            if window.last_input_was_keyboard()
                                && self.volume_focus.is_focused(window)
                            {
                                HIGHLIGHT
                            } else {
                                SHADOW
                            },
                            BEVEL_LIGHT,
                            2.0,
                        ))
                        .child(rail_thumb(px(TRACK_WIDTH), progress))
                        .on_a11y_action(gpui::AccessibleAction::SetValue, move |data, _, app| {
                            if let Some(gpui::accesskit::ActionData::NumericValue(value)) = data {
                                let _ = set_entity.update(app, |this, _| {
                                    this.set_volume(value.clamp(0.0, 100.0));
                                });
                            }
                        })
                        .on_a11y_action(gpui::AccessibleAction::Increment, move |_, _, app| {
                            let _ = inc_entity.update(app, |this, _| {
                                this.set_volume((display + 5.0).clamp(0.0, 100.0));
                            });
                        })
                        .on_a11y_action(gpui::AccessibleAction::Decrement, move |_, _, app| {
                            let _ = dec_entity.update(app, |this, _| {
                                this.set_volume((display - 5.0).clamp(0.0, 100.0));
                            });
                        })
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(move |this, event: &gpui::MouseDownEvent, window, cx| {
                                let Some(rail) = input.get() else { return };
                                cx.stop_propagation();
                                this.volume_focus.focus(window, cx);
                                let value = rail.volume_at(event.position.x);
                                this.volume_drag = Some((rail, value));
                                this.set_volume(value);
                                cx.notify();
                            }),
                        ),
                    measured,
                )
                .w(px(TRACK_WIDTH))
                .h_full()
                .flex_shrink_0(),
            )
    }

    pub(super) fn set_volume_at(&mut self, x: Pixels) {
        if let Some((rail, current)) = self.volume_drag.as_mut() {
            let value = rail.volume_at(x);
            if value != *current {
                *current = value;
                self.set_volume(value);
            }
        }
    }

    fn drag_volume(&self) -> Option<f64> {
        self.volume_drag.map(|(_, value)| value)
    }

    pub(super) fn volume_display(&self, state: &PlaybackState) -> f64 {
        self.drag_volume()
            .or_else(|| {
                self.volume_commit
                    .filter(|(_, at)| at.elapsed() < Duration::from_millis(250))
                    .map(|(value, _)| value)
            })
            .unwrap_or_else(|| {
                if state.muted == Some(true) {
                    0.0
                } else {
                    state.volume.unwrap_or_default()
                }
            })
    }

    pub(super) fn chrome(
        &self,
        state: &PlaybackState,
        position: f64,
        total: f64,
        window: &Window,
        cx: &Context<Self>,
    ) -> Div {
        let timeline = self.timeline(state, position, window, cx);
        let transport = self.transport(state, position, total, window, cx);
        let mut bar = div()
            .absolute()
            .bottom_0()
            .left_0()
            .right_0()
            .h(px(self.bottom(window)))
            .flex()
            .flex_col()
            .bg(rgb(SURFACE))
            .text_color(rgb(BLACK));
        if self.view == ViewMode::Compact {
            bar = bar.child(timeline);
        } else {
            bar = bar.child(timeline).child(transport);
        }
        bar
    }

    pub(super) fn playlist_panel(
        &self,
        state: &PlaybackState,
        position: f64,
        total: f64,
        window: &Window,
        cx: &Context<Self>,
    ) -> impl IntoElement {
        let opening = state.phase == PlaybackPhase::Opening;
        let catalog = self.catalog_episodes();
        div()
            .id("playlist-panel")
            .on_drop(
                cx.listener(|this, paths: &gpui::ExternalPaths, window, cx| {
                    let paths = paths.paths().iter().take(128).cloned().collect::<Vec<_>>();
                    if paths.is_empty() {
                        return;
                    }
                    cx.stop_propagation();
                    this.add_files(move || paths, true, window, cx);
                }),
            )
            .absolute()
            .right(self.video_inset(window))
            .top(px(self.top(window)) + self.video_inset(window))
            .bottom(px(self.bottom(window)) + self.video_inset(window))
            .w(px(self.video_right(window)))
            .bg(rgb(SURFACE))
            .border_l_2()
            .border_color(rgb(SHADOW))
            .flex()
            .flex_col()
            .text_size(px(12.0))
            .child(bevel(SHADOW, BEVEL_LIGHT, 2.0))
            .child(
                div()
                    .h(px(24.0))
                    .px(px(4.0))
                    .flex()
                    .items_center()
                    .justify_between()
                    .border_b_2()
                    .border_color(rgb(SHADOW))
                    .font_weight(gpui::FontWeight::BOLD)
                    .child(div().px(px(4.0)).child("Плейлист"))
                    .child(
                        button("playlist-close", "Закрыть плейлист", "X", 16.0, false).on_click(
                            cx.listener(|this, _, window, cx| {
                                this.activate(Action::Playlist, window, cx)
                            }),
                        ),
                    ),
            )
            .when(self.queue.services.is_some(), |panel| {
                panel.child(
                    div().p(px(4.0)).child(
                        div()
                            .id("playlist-add")
                            .role(gpui::Role::Button)
                            .accessibility_id("playlist-add")
                            .aria_label(if self.queue.adding {
                                "Выбор файлов…"
                            } else {
                                "Добавить файлы"
                            })
                            .relative()
                            .h(px(26.0))
                            .flex()
                            .items_center()
                            .justify_center()
                            .gap(px(4.0))
                            .bg(rgb(SURFACE))
                            .child(bevel(BEVEL_LIGHT, BEVEL_DARK, 1.0))
                            .child(icon("Plus", 14.0, BLACK))
                            .child(if self.queue.adding {
                                "Выбор файлов…"
                            } else {
                                "Добавить файлы"
                            })
                            .when(!self.queue.adding && !self.switching, |button| {
                                button
                                    .focusable()
                                    .tab_stop(true)
                                    .cursor_pointer()
                                    .hover(|style| style.bg(rgb(RAISED)))
                                    .focus_visible(|style| style.bg(rgb(RAISED)))
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.add_queue_files(window, cx)
                                    }))
                            }),
                    ),
                )
            })
            .when_some(catalog, |panel, episodes| {
                panel.child(
                    gpui::uniform_list(
                        "catalog-episodes",
                        episodes.labels.len(),
                        cx.processor(move |this, range: std::ops::Range<usize>, _, cx| {
                            let Some(episodes) = this.catalog_episodes() else {
                                return Vec::new();
                            };
                            range
                                .map(|index| {
                                    let active = index == episodes.selected;
                                    let cursor = this.playlist_cursor_index() == Some(index);
                                    div()
                                        .id(("catalog-episode", index))
                                        .h(px(32.0))
                                        .px(px(8.0))
                                        .flex()
                                        .items_center()
                                        .truncate()
                                        .role(gpui::Role::ListItem)
                                        .accessibility_id(format!("catalog-episode-{index}"))
                                        .aria_label(episodes.labels[index].clone())
                                        .aria_selected(active)
                                        .bg(rgb(if active {
                                            NAVY
                                        } else if cursor {
                                            HIGHLIGHT
                                        } else {
                                            SURFACE
                                        }))
                                        .when(cursor, |row| row.border_1().border_color(rgb(NAVY)))
                                        .text_color(rgb(if active { WHITE } else { BLACK }))
                                        .child(episodes.labels[index].clone())
                                        .when(!active, |row| {
                                            row.cursor_pointer().tab_stop(true).on_click(
                                                cx.listener(move |player, _, window, cx| {
                                                    player.open_catalog_episode(index, window, cx)
                                                }),
                                            )
                                        })
                                })
                                .collect()
                        }),
                    )
                    .flex_1()
                    .min_h_0()
                    .track_scroll(&self.playlist_scroll),
                )
            })
            .when(catalog.is_none() && self.queue.files.is_empty(), |panel| {
                panel.child(
                    div()
                        .py(px(16.0))
                        .flex()
                        .flex_col()
                        .items_center()
                        .gap(px(4.0))
                        .child(icon("ListVideo", 24.0, SHADOW))
                        .child("Очередь пуста"),
                )
            })
            .when(!self.queue.files.is_empty(), |panel| {
                panel.child(
                    div()
                        .px(px(8.0))
                        .py(px(2.0))
                        .text_color(rgb(SHADOW))
                        .child(format!("Файлов: {}", self.queue.files.len())),
                )
            })
            .when(!self.queue.files.is_empty(), |panel| {
                panel.child(
                    gpui::uniform_list(
                        "playlist-entries",
                        self.queue.files.len(),
                        cx.processor(move |this, range: std::ops::Range<usize>, window, cx| {
                            this.request_queue_card(range.clone(), cx);
                            range
                                .map(|index| {
                                    this.playlist_entry(index, opening, position, total, window, cx)
                                })
                                .collect()
                        }),
                    )
                    .flex_1()
                    .min_h_0()
                    .track_scroll(&self.playlist_scroll),
                )
            })
    }

    fn playlist_entry(
        &self,
        index: usize,
        opening: bool,
        position: f64,
        total: f64,
        window: &Window,
        cx: &Context<Self>,
    ) -> Div {
        let current = self.queue.index == Some(index);
        let failure = current && self.session.worker.borrow().is_none() && !self.switching;
        let can_open = !self.switching && (!current || failure);
        let foreground = if current { WHITE } else { BLACK };
        let path = &self.queue.files[index];
        let title = self.queue.title(path);
        let row_id = gpui::SharedString::from(path.to_string_lossy().into_owned());
        let art = self.queue.cards.get(path).and_then(Option::as_ref);
        let duration = if current && total > 0.0 {
            total
        } else {
            art.map_or(0.0, |card| card.duration)
        };
        let editable = self.queue.services.is_some() && !self.switching;
        let progress = total > 0.0 && current;
        let preview = QueueDragLabel {
            title: title.clone(),
            image: art.map(|card| card.image.clone()),
            index,
            duration,
            current,
            progress: if progress {
                (position / total).clamp(0.0, 1.0) as f32
            } else {
                0.0
            },
        };
        div().h(px(82.0)).px(px(4.0)).py(px(2.0)).child(
            div()
                .id(row_id)
                .role(gpui::Role::ListItem)
                .accessibility_id(format!("playlist-entry-{index}"))
                .aria_label(title.clone())
                .aria_selected(current)
                .relative()
                .flex()
                .flex_col()
                .flex_shrink_0()
                .p(px(6.0))
                .bg(rgb(if current { NAVY } else { WHITE }))
                .when(self.playlist_cursor_index() == Some(index), |row| {
                    row.border_2().border_color(rgb(NAVY))
                })
                .text_color(rgb(foreground))
                .when(editable, |element| {
                    element
                        .drag_over(|style, _: &QueueDrag, _, _| style.bg(rgb(HIGHLIGHT)))
                        .on_drop(cx.listener(move |this, dragged: &QueueDrag, _, cx| {
                            if let Some(from) =
                                this.queue.files.iter().position(|path| path == &dragged.0)
                            {
                                this.move_queue_entry(from, index, cx);
                            }
                        }))
                })
                .child(if current {
                    bevel(BEVEL_LIGHT, SHADOW, 2.0)
                } else {
                    bevel(SHADOW, BEVEL_LIGHT, 2.0)
                })
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(6.0))
                        .when(self.queue.services.is_some(), |row| {
                            row.child(
                                div()
                                    .id("playlist-grip")
                                    .h(px(64.0))
                                    .w(px(16.0))
                                    .flex_shrink_0()
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .aria_label("Перетащить для изменения порядка")
                                    .child(icon("GripVertical", 16.0, foreground))
                                    .when(editable, |grip| {
                                        let preview = preview.clone();
                                        grip.cursor_grab().on_drag(
                                            QueueDrag(path.clone()),
                                            move |_, _, _, cx| {
                                                let preview = preview.clone();
                                                cx.new(|_| preview)
                                            },
                                        )
                                    }),
                            )
                        })
                        .child(
                            div()
                                .id("playlist-play")
                                .role(gpui::Role::Button)
                                .aria_label(title.clone())
                                .flex()
                                .items_center()
                                .gap(px(6.0))
                                .min_w_0()
                                .flex_1()
                                .when(can_open, |element| {
                                    element
                                        .focusable()
                                        .tab_stop(true)
                                        .cursor_pointer()
                                        .hover(move |style| {
                                            style.bg(rgb(if current { HIGHLIGHT } else { RAISED }))
                                        })
                                        .focus_visible(move |style| {
                                            style.bg(rgb(if current { HIGHLIGHT } else { RAISED }))
                                        })
                                        .on_click(cx.listener(move |this, _, window, cx| {
                                            this.activate(Action::Episode(index), window, cx)
                                        }))
                                })
                                .child(
                                    div()
                                        .relative()
                                        .flex()
                                        .items_center()
                                        .justify_center()
                                        .w(px(112.0).min(px(self.video_right(window) * 0.4)))
                                        .h(px(64.0))
                                        .flex_shrink_0()
                                        .bg(rgb(if current { SHADOW } else { SURFACE }))
                                        .overflow_hidden()
                                        .child(bevel(SHADOW, BEVEL_LIGHT, 2.0))
                                        .when_some(art, |thumbnail, card| {
                                            thumbnail.child(
                                                gpui::img(card.image.clone())
                                                    .absolute()
                                                    .inset(px(2.0))
                                                    .size_full()
                                                    .object_fit(gpui::ObjectFit::Cover),
                                            )
                                        })
                                        .when(art.is_none() && !current, |thumbnail| {
                                            thumbnail.child(icon("ListVideo", 16.0, foreground))
                                        })
                                        .when(current, |thumbnail| {
                                            thumbnail.child(
                                                div()
                                                    .absolute()
                                                    .inset(px(2.0))
                                                    .bg(rgb(0x000000).opacity(0.45))
                                                    .flex()
                                                    .items_center()
                                                    .justify_center()
                                                    .child(icon("Play", 24.0, WHITE)),
                                            )
                                        })
                                        .child(
                                            div()
                                                .absolute()
                                                .top(px(2.0))
                                                .left(px(2.0))
                                                .px(px(4.0))
                                                .bg(rgb(SURFACE))
                                                .text_color(rgb(BLACK))
                                                .child((index + 1).to_string()),
                                        )
                                        .when(duration > 0.0, |thumbnail| {
                                            thumbnail.child(
                                                div()
                                                    .absolute()
                                                    .bottom(px(2.0))
                                                    .right(px(2.0))
                                                    .px(px(4.0))
                                                    .bg(rgb(BLACK).opacity(0.7))
                                                    .text_color(rgb(WHITE))
                                                    .child(clock(duration as u64)),
                                            )
                                        }),
                                )
                                .child(
                                    div()
                                        .min_w_0()
                                        .flex_1()
                                        .flex()
                                        .flex_col()
                                        .gap(px(2.0))
                                        .child(
                                            div()
                                                .truncate()
                                                .when(current, |title| {
                                                    title.font_weight(gpui::FontWeight::BOLD)
                                                })
                                                .child(title),
                                        )
                                        .when(current && opening, |entry| {
                                            entry.child(if failure {
                                                "Ошибка открытия"
                                            } else {
                                                "Открытие…"
                                            })
                                        }),
                                ),
                        )
                        .when(self.queue.services.is_some(), |row| {
                            row.child(
                                button(
                                    "playlist-remove",
                                    "Убрать из очереди",
                                    "X",
                                    20.0,
                                    !editable,
                                )
                                .on_click(cx.listener(
                                    move |this, _, window, cx| {
                                        this.remove_queue_entry(index, window, cx)
                                    },
                                )),
                            )
                        }),
                )
                .when(progress, |entry| {
                    entry.child(
                        div()
                            .absolute()
                            .left(px(6.0))
                            .right(px(6.0))
                            .bottom(px(2.0))
                            .h(px(2.0))
                            .bg(rgb(WHITE))
                            .child(
                                div()
                                    .h_full()
                                    .w(gpui::relative((position / total).clamp(0.0, 1.0) as f32))
                                    .bg(rgb(HIGHLIGHT)),
                            ),
                    )
                }),
        )
    }

    fn settings_tabs(&self, cx: &Context<Self>) -> impl IntoElement {
        div()
            .id("player-settings-tabs")
            .track_focus(&self.settings_tabs_focus)
            .role(gpui::Role::TabList)
            .aria_label("Вкладки параметров плеера")
            .flex()
            .flex_wrap()
            .items_end()
            .gap(px(4.0))
            .border_b_2()
            .border_color(rgb(SHADOW))
            .focus_visible(|style| style.border_color(rgb(NAVY)))
            .on_key_down(cx.listener(|this, event: &gpui::KeyDownEvent, window, cx| {
                if this.menu.is_none()
                    && let Some(tab) = this
                        .settings_tab
                        .navigate(&event.keystroke.key)
                        .and_then(|tab| tab.activate(this.settings_tab))
                {
                    this.settings_tab = tab;
                    window.prevent_default();
                    cx.stop_propagation();
                    cx.notify();
                }
            }))
            .children(SettingsTab::ALL.map(|tab| {
                let selected = self.settings_tab == tab;
                div()
                    .id(("player-settings-tab", tab as usize))
                    .role(gpui::Role::Tab)
                    .accessibility_id(format!("player-settings-tab-{}", tab as usize))
                    .aria_label(tab.label())
                    .aria_selected(selected)
                    .relative()
                    .flex()
                    .items_center()
                    .h(px(24.0))
                    .px(px(10.0))
                    .text_size(px(12.0))
                    .text_color(rgb(BLACK))
                    .bg(rgb(if selected { RAISED } else { SURFACE }))
                    .when(selected, |tab| {
                        tab.font_weight(gpui::FontWeight::BOLD)
                            .pl(px(11.0))
                            .pr(px(9.0))
                            .pt(px(2.0))
                            .a11y_synthetic_children(|builder| {
                                builder.parent_node().set_disabled();
                            })
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.settings_tabs_focus.focus(window, cx);
                            }))
                            .child(bevel(BEVEL_DARK, BEVEL_LIGHT, 2.0))
                    })
                    .when(!selected, |element| {
                        element
                            .cursor_pointer()
                            .hover(|style| style.bg(rgb(RAISED)))
                            .on_click(cx.listener(move |this, _, window, cx| {
                                if let Some(tab) = tab.activate(this.settings_tab) {
                                    this.settings_tab = tab;
                                    this.settings_tabs_focus.focus(window, cx);
                                    cx.notify();
                                }
                            }))
                            .child(bevel(BEVEL_LIGHT, SHADOW, 2.0))
                    })
                    .child(tab.label())
            }))
    }

    fn jump_field(&self, window: &Window, cx: &Context<Self>) -> Div {
        let focused = self.jump_focus.is_focused(window);
        let selected = focused && self.jump.selected();
        let text = if focused && !selected {
            self.jump.display()
        } else if self.jump.value().is_empty() {
            "чч:мм:сс".into()
        } else {
            self.jump.value().into()
        };
        div()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(
                        div()
                            .id("jump-time-input")
                            .role(gpui::Role::TextInput)
                            .aria_label("Перейти к времени")
                            .aria_value(self.jump.value().to_owned())
                            .track_focus(&self.jump_focus)
                            .min_w(px(144.0))
                            .px(px(4.0))
                            .py(px(2.0))
                            .border_1()
                            .border_color(rgb(if focused { NAVY } else { SHADOW }))
                            .bg(rgb(if selected { NAVY } else { WHITE }))
                            .text_color(rgb(if selected { WHITE } else { BLACK }))
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.jump_focus.focus(window, cx);
                                cx.notify();
                            }))
                            .child(text),
                    )
                    .child(
                        button("jump-time-submit", "Перейти", "Play", 24.0, false)
                            .w_auto()
                            .px(px(6.0))
                            .child("Перейти")
                            .on_click(
                                cx.listener(|this, _, window, cx| this.submit_jump(window, cx)),
                            ),
                    ),
            )
            .when(self.jump.invalid, |field| field.child("Неверный формат"))
    }

    pub(super) fn overlay_panel(
        &self,
        panel: Panel,
        state: &PlaybackState,
        window: &Window,
        cx: &Context<Self>,
    ) -> impl IntoElement {
        let mut body = div().flex().flex_col().gap(px(8.0));
        match panel {
            Panel::Shortcuts => {
                let defaults = [
                    ("Space", "Воспроизведение / пауза"),
                    ("← / →", "Назад / вперёд на 5 секунд"),
                    ("↑ / ↓", "Громкость"),
                    ("M", "Выключить звук"),
                    ("F / F11", "Полный экран"),
                    ("L", "Плейлист"),
                    (", / .", "Предыдущий / следующий кадр"),
                    ("Shift+F10", "Контекстное меню"),
                    ("Esc", "Закрыть панель или выйти из полноэкранного режима"),
                ];
                let bindings = self.shortcuts.as_ref().map(|keys| {
                    keys.iter()
                        .map(|key| (key.display.as_str(), key.label.as_str()))
                        .collect::<Vec<_>>()
                });
                for (hint, label) in bindings.as_deref().unwrap_or(&defaults) {
                    body = body.child(
                        div()
                            .flex()
                            .justify_between()
                            .gap(px(6.0))
                            .child((*label).to_owned())
                            .child((*hint).to_owned()),
                    );
                }
            }
            Panel::JumpToTime => {
                body = body.child(self.jump_field(window, cx));
            }
            Panel::StreamStatistics => {
                let stats = state.statistics.as_ref();
                let text = |value: Option<String>| value.unwrap_or_else(|| "—".into());
                let size = |bytes: f64| format!("{:.1} МиБ", bytes / 1_048_576.0);
                let resolution = stats
                    .and_then(|stats| stats.width.zip(stats.height))
                    .map(|(width, height)| format!("{width} × {height}"));
                let quality = state
                    .stream_choice
                    .as_ref()
                    .map(|choice| choice.quality.clone());
                let status = if state.buffering {
                    stats.and_then(|stats| stats.buffering_percent).map_or_else(
                        || "Буферизация".into(),
                        |percent| format!("Буферизация · {percent}%"),
                    )
                } else if stats.is_some_and(|stats| stats.cache_idle) {
                    "Ожидание данных".into()
                } else if state.live {
                    "Прямой эфир".into()
                } else {
                    match state.phase {
                        PlaybackPhase::Ready if state.paused == Some(true) => "Пауза",
                        PlaybackPhase::Ready => "Воспроизведение",
                        PlaybackPhase::Failed => "Ошибка",
                        PlaybackPhase::Closed => "Закрыто",
                        _ => "Подключение",
                    }
                    .into()
                };
                for (index, (label, value)) in [
                    ("Состояние", status),
                    ("Качество", text(quality)),
                    (
                        "В буфере",
                        text(
                            state
                                .buffered_ahead_seconds
                                .map(|seconds| format!("{seconds:.1} с")),
                        ),
                    ),
                    (
                        "Объём буфера",
                        text(
                            stats
                                .and_then(|stats| stats.cached_bytes)
                                .map(|bytes| size(bytes as f64)),
                        ),
                    ),
                    (
                        "Скорость загрузки",
                        text(
                            state
                                .cache_bytes_per_second
                                .map(|bytes| format!("{}/с", size(bytes))),
                        ),
                    ),
                    ("Разрешение", text(resolution)),
                    (
                        "Частота кадров",
                        text(
                            stats
                                .and_then(|stats| stats.fps)
                                .map(|fps| format!("{fps:.2} кадр/с")),
                        ),
                    ),
                    (
                        "Пропущено кадров",
                        text(
                            stats
                                .and_then(|stats| stats.dropped)
                                .map(|count| count.to_string()),
                        ),
                    ),
                ]
                .into_iter()
                .enumerate()
                {
                    if !self.network && (1..=4).contains(&index) {
                        continue;
                    }
                    body = body.child(
                        div()
                            .flex()
                            .justify_between()
                            .gap(px(6.0))
                            .child(label)
                            .child(value),
                    );
                }
            }
            Panel::Settings => match self.settings_tab {
                SettingsTab::Screen => {
                    body = body
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child("Вид")
                                .child(self.select(
                                    "panel-view",
                                    "Вид",
                                    self.view.label().into(),
                                    VIEW,
                                    cx,
                                )),
                        )
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .gap(px(8.0))
                                .child("Кадр при наведении на шкалу")
                                .child(
                                    div().w(gpui::relative(0.7)).child(
                                        checkbox(
                                            "timeline-images",
                                            "Кадр при наведении на шкалу",
                                            self.timeline_images,
                                        )
                                        .on_click(
                                            cx.listener(|this, _, _, cx| {
                                                this.toggle_timeline_images(cx);
                                            }),
                                        ),
                                    ),
                                ),
                        );
                }
                SettingsTab::Playback => {
                    if self.network {
                        body = body.child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child("Сетевой буфер")
                                .child(self.select(
                                    "network-buffer",
                                    "Сетевой буфер",
                                    format!("{} с", self.stream_buffer.seconds()),
                                    STREAM_BUFFER,
                                    cx,
                                )),
                        );
                    } else {
                        body = body.child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child("Профиль")
                                .child(self.select(
                                    "playback-profile",
                                    "Профиль",
                                    profile_label(self.profile).into(),
                                    PROFILE,
                                    cx,
                                )),
                        );
                    }
                    body = body.child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child("Скорость")
                            .child(self.select(
                                "panel-speed",
                                "Скорость",
                                format!("{}x", state.speed.unwrap_or(1.0)),
                                SPEED,
                                cx,
                            )),
                    );
                    body = body.child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child("В конце файла")
                            .child(self.select(
                                "panel-eof",
                                "В конце файла",
                                self.end_action.label().into(),
                                EOF,
                                cx,
                            )),
                    );
                    let seconds = self.chapter_offset;
                    body = body.child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child("Смещение главы")
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap(px(4.0))
                                    .child(
                                        button(
                                            "chapter-offset-minus",
                                            "Уменьшить смещение главы",
                                            "ChevronsLeft",
                                            18.0,
                                            seconds <= -10,
                                        )
                                        .on_click(
                                            cx.listener(move |this, _, _, cx| {
                                                this.set_chapter_offset(seconds - 1, cx)
                                            }),
                                        ),
                                    )
                                    .child(format!("{seconds:+} с"))
                                    .child(
                                        button(
                                            "chapter-offset-plus",
                                            "Увеличить смещение главы",
                                            "ChevronsRight",
                                            18.0,
                                            seconds >= 10,
                                        )
                                        .on_click(
                                            cx.listener(move |this, _, _, cx| {
                                                this.set_chapter_offset(seconds + 1, cx)
                                            }),
                                        ),
                                    ),
                            ),
                    );
                }
                SettingsTab::Sound => {
                    let seconds = self.fade_seconds;
                    body = body
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child("Выровнять громкость")
                                .child(
                                    div().w(gpui::relative(0.7)).child(
                                        checkbox("loudnorm", "Выровнять громкость", self.loudnorm)
                                            .on_click(cx.listener(|this, _, _, cx| {
                                                this.set_audio_effects(
                                                    !this.loudnorm,
                                                    this.fade_seconds,
                                                    cx,
                                                );
                                            })),
                                    ),
                                ),
                        )
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child("Плавные переходы")
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(4.0))
                                        .child(
                                            button(
                                                "fade-minus",
                                                "Сократить плавный переход",
                                                "ChevronsLeft",
                                                18.0,
                                                seconds == 0,
                                            )
                                            .on_click(
                                                cx.listener(|this, _, _, cx| {
                                                    this.set_audio_effects(
                                                        this.loudnorm,
                                                        this.fade_seconds.saturating_sub(1),
                                                        cx,
                                                    )
                                                }),
                                            ),
                                        )
                                        .child(format!("{seconds} с"))
                                        .child(
                                            button(
                                                "fade-plus",
                                                "Удлинить плавный переход",
                                                "ChevronsRight",
                                                18.0,
                                                seconds >= 12,
                                            )
                                            .on_click(
                                                cx.listener(|this, _, _, cx| {
                                                    this.set_audio_effects(
                                                        this.loudnorm,
                                                        this.fade_seconds + 1,
                                                        cx,
                                                    )
                                                }),
                                            ),
                                        ),
                                ),
                        );
                    for (subtitle, label, root, value, down_id, up_id, tracks_id) in [
                        (
                            false,
                            "Смещение аудио",
                            2,
                            state.audio_delay,
                            "audio-delay-minus",
                            "audio-delay-plus",
                            "panel-audio",
                        ),
                        (
                            true,
                            "Смещение субтитров",
                            1,
                            state.subtitle_delay,
                            "subtitle-delay-minus",
                            "subtitle-delay-plus",
                            "panel-subs",
                        ),
                    ] {
                        let seconds = value.unwrap_or_default();
                        let adjust = |delta: f64| {
                            cx.listener(move |this, _, _, _| {
                                this.send(Command::TrackDelay {
                                    subtitle,
                                    seconds: (seconds + delta).clamp(-3600.0, 3600.0),
                                });
                            })
                        };
                        body = body.child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child(label)
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(4.0))
                                        .child(
                                            button(
                                                down_id,
                                                "Уменьшить смещение",
                                                "ChevronsLeft",
                                                18.0,
                                                false,
                                            )
                                            .on_click(adjust(-0.1)),
                                        )
                                        .child(format!("{seconds:+.1} с"))
                                        .child(
                                            button(
                                                up_id,
                                                "Увеличить смещение",
                                                "ChevronsRight",
                                                18.0,
                                                false,
                                            )
                                            .on_click(adjust(0.1)),
                                        ),
                                ),
                        );
                        body = body.child(
                            div().flex().justify_end().child(
                                self.select(
                                    tracks_id,
                                    if subtitle {
                                        "Субтитры"
                                    } else {
                                        "Аудио"
                                    },
                                    if subtitle {
                                        "Субтитры"
                                    } else {
                                        "Аудио"
                                    }
                                    .into(),
                                    root,
                                    cx,
                                ),
                            ),
                        );
                    }
                }
            },
        }
        let heading = match panel {
            Panel::Settings => "Настройки",
            Panel::Shortcuts => "Горячие клавиши",
            Panel::StreamStatistics if self.network => "Статистика потока",
            Panel::StreamStatistics => "Диагностика",
            Panel::JumpToTime => "Перейти к времени",
        };
        div()
            .id("player-panel-overlay")
            .absolute()
            .inset_0()
            .flex()
            .justify_center()
            .items_center()
            .child(
                div()
                    .id("player-panel-backdrop")
                    .absolute()
                    .inset_0()
                    .bg(rgb(0x000000).opacity(0.5))
                    .occlude()
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.close_panel(window, cx);
                    })),
            )
            .child(
                div()
                    .id("player-panel")
                    .track_focus(&self.panel_focus)
                    .tab_group()
                    .role(gpui::Role::Dialog)
                    .occlude()
                    .aria_label(heading)
                    .w(px(576.0).min((window.viewport_size().width - px(16.0)).max(px(0.0))))
                    .max_h(gpui::relative(0.8))
                    .border_2()
                    .border_color(rgb(SHADOW))
                    .bg(rgb(SURFACE))
                    .text_color(rgb(BLACK))
                    .flex()
                    .flex_col()
                    .child(
                        div()
                            .p(px(4.0))
                            .bg(rgb(NAVY))
                            .text_color(rgb(WHITE))
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap(px(4.0))
                                    .child(icon("Monitor", 12.0, WHITE))
                                    .child(
                                        div().font_weight(gpui::FontWeight::BOLD).child(heading),
                                    ),
                            )
                            .child(button("panel-close", "Закрыть", "X", 16.0, false).on_click(
                                cx.listener(|this, _, window, cx| this.close_panel(window, cx)),
                            )),
                    )
                    .child(
                        div()
                            .p(px(8.0))
                            .min_h_0()
                            .flex()
                            .flex_col()
                            .gap(px(8.0))
                            .when(panel == Panel::Settings, |body| {
                                body.child(self.settings_tabs(cx))
                            })
                            .child(
                                div()
                                    .id(("player-panel-content", self.settings_tab as usize))
                                    .when(panel == Panel::Settings, |body| {
                                        body.role(gpui::Role::TabPanel)
                                            .aria_label(self.settings_tab.label())
                                    })
                                    .min_h_0()
                                    .overflow_y_scroll()
                                    .child(body),
                            ),
                    ),
            )
    }
}
