(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i += 1) {
        var key = keys[i];
        var val = attrs[key];
        if (val === undefined || val === null || val === false) continue;
        if (key === 'className') {
          node.className = val;
        } else if (key === 'textContent') {
          node.textContent = val;
        } else if (key === 'checked') {
          node.checked = Boolean(val);
        } else if (key === 'disabled') {
          node.disabled = Boolean(val);
        } else if (key === 'readOnly') {
          node.readOnly = Boolean(val);
        } else if (key === 'autofocus') {
          node.autofocus = Boolean(val);
        } else if (key.indexOf('on') === 0 && typeof val === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else {
          node.setAttribute(key, String(val));
        }
      }
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children];
      for (var c = 0; c < list.length; c += 1) {
        var child = list[c];
        if (child === undefined || child === null || child === false) continue;
        if (typeof child === 'string' || typeof child === 'number') {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      }
    }
    return node;
  }

  function resolveSafeImageSrc(rawSrc) {
    if (!rawSrc) return null;
    var trimmed = String(rawSrc).trim().replace(/\\/g, '/');
    if (trimmed.indexOf('..') !== -1) return null;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return null;
    if (trimmed.indexOf('data/images/') === 0) return trimmed;
    if (trimmed.indexOf('images/') === 0) return 'data/' + trimmed;
    if (trimmed.indexOf('/data/images/') === 0) return trimmed.slice(1);
    if (trimmed.indexOf('/') === -1) return 'data/images/' + trimmed;
    return null;
  }

  function renderKatexNode(tex, displayMode) {
    var span = document.createElement(displayMode ? 'div' : 'span');
    if (displayMode) span.className = 'math-block';
    if (root.katex && typeof root.katex.render === 'function') {
      try {
        root.katex.render(tex, span, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false,
          trust: false,
        });
        return span;
      } catch (_err) {
        // fallback to plain text below
      }
    }
    span.textContent = displayMode ? '$$' + tex + '$$' : '$' + tex + '$';
    return span;
  }

  function openImageZoom(src, altText) {
    var img = el('img', {
      src: src,
      alt: altText,
      style: 'max-width:100%;height:auto;display:block;margin:0 auto;',
    });
    openModalDialog({
      title: altText || 'Xem ảnh',
      body: img,
      actions: [
        {
          label: 'Đóng',
          className: 'btn btn-secondary',
          autofocus: true,
          onClick: function (close) {
            close();
          },
        },
      ],
    });
  }

  function renderInlineTokens(text, parent) {
    var i = 0;
    var buf = '';
    var flushText = function () {
      if (buf.length > 0) {
        parent.appendChild(document.createTextNode(buf));
        buf = '';
      }
    };

    while (i < text.length) {
      var ch = text[i];

      // Escaped dollar \$
      if (ch === '\\' && text[i + 1] === '$') {
        buf += '$';
        i += 2;
        continue;
      }

      // Inline math $...$
      if (ch === '$') {
        var endMath = -1;
        for (var m = i + 1; m < text.length; m += 1) {
          if (text[m] === '$' && text[m - 1] !== '\\') {
            endMath = m;
            break;
          }
        }
        if (endMath !== -1) {
          flushText();
          var tex = text.slice(i + 1, endMath);
          parent.appendChild(renderKatexNode(tex, false));
          i = endMath + 1;
          continue;
        }
      }

      // Inline code `...`
      if (ch === '`') {
        var endCode = text.indexOf('`', i + 1);
        if (endCode !== -1) {
          flushText();
          parent.appendChild(el('code', { textContent: text.slice(i + 1, endCode) }));
          i = endCode + 1;
          continue;
        }
      }

      // Markdown image ![alt](src)
      if (ch === '!' && text[i + 1] === '[') {
        var closeBracket = text.indexOf(']', i + 2);
        if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
          var closeParen = text.indexOf(')', closeBracket + 2);
          if (closeParen !== -1) {
            flushText();
            var alt = text.slice(i + 2, closeBracket);
            var rawSrc = text.slice(closeBracket + 2, closeParen);
            var safeSrc = resolveSafeImageSrc(rawSrc);
            if (safeSrc) {
              var btn = el('button', {
                type: 'button',
                className: 'question-image-btn',
                'aria-label': 'Phóng to hình ảnh: ' + (alt || 'Minh họa'),
                onClick: function () {
                  openImageZoom(safeSrc, alt || 'Hình ảnh câu hỏi');
                },
              });
              var img = el('img', {
                src: safeSrc,
                alt: alt || 'Hình ảnh câu hỏi',
                onError: function () {
                  var fallback = el('span', {
                    className: 'notice notice-warning',
                    textContent: 'Không thể tải hình ảnh (' + rawSrc + ').',
                  });
                  btn.replaceWith(fallback);
                },
              });
              btn.appendChild(img);
              parent.appendChild(btn);
            } else {
              parent.appendChild(
                el('span', {
                  className: 'notice notice-warning',
                  textContent: 'Đường dẫn ảnh không hợp lệ (' + rawSrc + ').',
                }),
              );
            }
            i = closeParen + 1;
            continue;
          }
        }
      }

      // Markdown link [label](href)
      if (ch === '[') {
        var lClose = text.indexOf(']', i + 1);
        if (lClose !== -1 && text[lClose + 1] === '(') {
          var hrefClose = text.indexOf(')', lClose + 2);
          if (hrefClose !== -1) {
            flushText();
            var label = text.slice(i + 1, lClose);
            var href = text.slice(lClose + 2, hrefClose).trim();
            var isSafeHref =
              href.indexOf('https://') === 0 ||
              href.indexOf('http://') === 0 ||
              href.indexOf('#') === 0;
            if (isSafeHref) {
              parent.appendChild(
                el('a', {
                  href: href,
                  target: href[0] === '#' ? undefined : '_blank',
                  rel: href[0] === '#' ? undefined : 'noopener noreferrer',
                  textContent: label,
                }),
              );
            } else {
              parent.appendChild(document.createTextNode(label));
            }
            i = hrefClose + 1;
            continue;
          }
        }
      }

      // Bold **...**
      if (ch === '*' && text[i + 1] === '*') {
        var endBold = text.indexOf('**', i + 2);
        if (endBold !== -1) {
          flushText();
          var strong = document.createElement('strong');
          renderInlineTokens(text.slice(i + 2, endBold), strong);
          parent.appendChild(strong);
          i = endBold + 2;
          continue;
        }
      }

      // Italic *...*
      if (ch === '*' && text[i + 1] !== '*') {
        var endItalic = text.indexOf('*', i + 1);
        if (endItalic !== -1 && endItalic > i + 1) {
          flushText();
          var em = document.createElement('em');
          renderInlineTokens(text.slice(i + 1, endItalic), em);
          parent.appendChild(em);
          i = endItalic + 1;
          continue;
        }
      }

      buf += ch;
      i += 1;
    }

    flushText();
  }

  function splitTableRow(line) {
    var trimmed = line.trim();
    if (trimmed.indexOf('|') === 0) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map(function (cell) {
      return cell.trim();
    });
  }

  function isTableSeparator(line) {
    var cells = splitTableRow(line);
    return (
      cells.length > 0 &&
      cells.every(function (c) {
        return /^:?-{2,}:?$/.test(c);
      })
    );
  }

  function renderMathMarkdown(rawText) {
    var container = el('div', { className: 'math-content' });
    var text = String(rawText || '').replace(/\r\n/g, '\n');
    var lines = text.split('\n');
    var idx = 0;

    while (idx < lines.length) {
      var line = lines[idx];
      var trimmed = line.trim();

      if (!trimmed) {
        idx += 1;
        continue;
      }

      // Block math $$...$$
      if (trimmed.indexOf('$$') === 0) {
        if (trimmed.length > 4 && trimmed.endsWith('$$')) {
          container.appendChild(renderKatexNode(trimmed.slice(2, -2).trim(), true));
          idx += 1;
          continue;
        }
        var mathLines = [trimmed.slice(2)];
        var endBlockIdx = -1;
        for (var k = idx + 1; k < lines.length; k += 1) {
          var lTrim = lines[k].trim();
          if (lTrim.endsWith('$$')) {
            mathLines.push(lTrim.slice(0, -2));
            endBlockIdx = k;
            break;
          }
          mathLines.push(lines[k]);
        }
        if (endBlockIdx !== -1) {
          container.appendChild(renderKatexNode(mathLines.join('\n').trim(), true));
          idx = endBlockIdx + 1;
          continue;
        }
      }

      // GFM Table
      if (
        line.indexOf('|') !== -1 &&
        idx + 1 < lines.length &&
        lines[idx + 1].indexOf('|') !== -1 &&
        isTableSeparator(lines[idx + 1])
      ) {
        var headers = splitTableRow(line);
        idx += 2;
        var rows = [];
        while (idx < lines.length && lines[idx].trim() && lines[idx].indexOf('|') !== -1) {
          rows.push(splitTableRow(lines[idx]));
          idx += 1;
        }

        var wrapper = el('div', {
          tabindex: '0',
          role: 'region',
          'aria-label': 'Bảng dữ liệu câu hỏi',
          className: 'table-wrapper',
        });
        var table = el('table');
        var thead = el('thead');
        var headRow = el('tr');
        for (var h = 0; h < headers.length; h += 1) {
          var th = el('th', { scope: 'col' });
          renderInlineTokens(headers[h], th);
          headRow.appendChild(th);
        }
        thead.appendChild(headRow);
        table.appendChild(thead);

        var tbody = el('tbody');
        for (var r = 0; r < rows.length; r += 1) {
          var tr = el('tr');
          for (var c = 0; c < headers.length; c += 1) {
            var td = el('td');
            renderInlineTokens(rows[r][c] || '', td);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
        wrapper.appendChild(table);
        container.appendChild(wrapper);
        continue;
      }

      // Unordered list
      if (/^[-*+]\s+/.test(trimmed)) {
        var ul = el('ul');
        while (idx < lines.length && /^\s*[-*+]\s+/.test(lines[idx])) {
          var li = el('li');
          renderInlineTokens(lines[idx].replace(/^\s*[-*+]\s+/, ''), li);
          ul.appendChild(li);
          idx += 1;
        }
        container.appendChild(ul);
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        var ol = el('ol');
        while (idx < lines.length && /^\s*\d+\.\s+/.test(lines[idx])) {
          var oli = el('li');
          renderInlineTokens(lines[idx].replace(/^\s*\d+\.\s+/, ''), oli);
          ol.appendChild(oli);
          idx += 1;
        }
        container.appendChild(ol);
        continue;
      }

      // Paragraph
      var pLines = [];
      while (
        idx < lines.length &&
        lines[idx].trim() &&
        lines[idx].trim().indexOf('$$') !== 0 &&
        !/^\s*[-*+]\s+/.test(lines[idx]) &&
        !/^\s*\d+\.\s+/.test(lines[idx]) &&
        !(
          lines[idx].indexOf('|') !== -1 &&
          idx + 1 < lines.length &&
          isTableSeparator(lines[idx + 1])
        )
      ) {
        pLines.push(lines[idx]);
        idx += 1;
      }
      var p = el('p');
      for (var pl = 0; pl < pLines.length; pl += 1) {
        if (pl > 0) p.appendChild(document.createElement('br'));
        renderInlineTokens(pLines[pl], p);
      }
      container.appendChild(p);
    }

    return container;
  }

  function openModalDialog(opts) {
    var existing = document.getElementById('ml-modal-dialog');
    if (existing) {
      if (existing.open) existing.close();
      existing.remove();
    }

    var titleId = 'ml-modal-title-' + Date.now();
    var dialog = el('dialog', {
      id: 'ml-modal-dialog',
      'aria-labelledby': titleId,
      className: opts.className || '',
    });

    var bodyWrapper = el('div', { className: 'dialog-body' });
    bodyWrapper.appendChild(
      el('h1', { id: titleId, className: 'dialog-title', textContent: opts.title || '' }),
    );
    if (typeof opts.body === 'string') {
      bodyWrapper.appendChild(el('p', { textContent: opts.body }));
    } else if (opts.body) {
      bodyWrapper.appendChild(opts.body);
    }

    var closeDialog = function () {
      if (dialog.open) {
        dialog.returnValue = '';
        dialog.close();
      }
      dialog.remove();
      if (opts.onClose) opts.onClose();
    };

    if (opts.actions && opts.actions.length > 0) {
      var actionsRow = el('div', { className: 'dialog-actions' });
      for (var i = 0; i < opts.actions.length; i += 1) {
        (function (act) {
          var btn = el('button', {
            type: 'button',
            className: act.className || 'btn btn-secondary',
            autofocus: act.autofocus,
            textContent: act.label,
            onClick: function () {
              if (act.onClick) act.onClick(closeDialog);
              else closeDialog();
            },
          });
          actionsRow.appendChild(btn);
        })(opts.actions[i]);
      }
      bodyWrapper.appendChild(actionsRow);
    }

    dialog.appendChild(bodyWrapper);

    dialog.addEventListener('cancel', function (ev) {
      ev.preventDefault();
      closeDialog();
    });

    var pressedOutside = false;
    var isOutside = function (e) {
      var r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', function (e) {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', function (e) {
      if (pressedOutside && isOutside(e)) closeDialog();
      pressedOutside = false;
    });

    document.body.appendChild(dialog);
    dialog.showModal();
    return { dialog: dialog, close: closeDialog };
  }

  var STATE_LABELS = {
    unanswered: 'Chưa trả lời',
    draft: 'Nháp chưa nộp',
    submitted: 'Đã nộp',
    dirty_after_submit: 'Có thay đổi chưa nộp',
  };

  var REVIEW_LABELS = {
    correct: 'Đúng',
    incorrect: 'Sai',
    unanswered: 'Bỏ trống',
    ungradable: 'Chưa có khóa chấm',
  };

  function updateQuestionItemState(refs, record, disabled) {
    var Engine = MLLab.Engine;
    var state = Engine.getQuestionAnswerState(record);
    var isFlagged = Boolean(record && record.flagged);

    if (refs.stateBadge) {
      refs.stateBadge.className =
        state === 'submitted'
          ? 'status-tag status-submitted'
          : state === 'draft' || state === 'dirty_after_submit'
            ? 'status-tag status-draft'
            : 'status-tag';
      refs.stateBadge.textContent = STATE_LABELS[state];
    }

    if (refs.flagBtn) {
      refs.flagBtn.setAttribute('aria-pressed', isFlagged ? 'true' : 'false');
      refs.flagBtn.textContent = isFlagged ? '⚑ Đã đánh dấu' : '⚐ Đánh dấu';
    }

    if (refs.commitBtn) {
      refs.commitBtn.disabled =
        disabled || (state !== 'draft' && state !== 'dirty_after_submit');
      refs.commitBtn.textContent =
        state === 'dirty_after_submit' || state === 'submitted' ? 'Nộp lại câu' : 'Nộp câu';
    }

    if (refs.clearBtn) {
      refs.clearBtn.hidden = state === 'unanswered';
      refs.clearBtn.disabled = disabled;
    }

    if (refs.statusNote) {
      if (state === 'submitted') {
        refs.statusNote.textContent = 'Đã lưu bản nộp cho câu này.';
      } else if (state === 'draft') {
        refs.statusNote.textContent = 'Đã lưu nháp tự động (bấm "Nộp câu" để ghi nhận).';
      } else if (state === 'dirty_after_submit') {
        refs.statusNote.textContent =
          'Đang giữ bản đã nộp trước đó — bấm "Nộp lại câu" để cập nhật.';
      } else {
        refs.statusNote.textContent = '';
      }
    }
  }

  function getProvenanceLabel(q) {
    if (!q.correct_answers || q.correct_answers.length === 0) return '';
    return q.answer_source === 'verified'
      ? 'Đáp án đã xác minh'
      : 'Đáp án tham khảo (AI giải)';
  }

  function renderExplanationPanel(q, defaultExpanded) {
    var expanded = Boolean(defaultExpanded);
    var panel = el('div', { className: 'explanation-panel' });
    var header = el('div', { className: 'explanation-header' });
    var titleWrap = el('div', { style: 'display: flex; flex-wrap: wrap; align-items: center; gap: 8px;' }, [
      el('strong', { textContent: 'Lời giải chi tiết' }),
    ]);
    var prov = getProvenanceLabel(q);
    if (prov) {
      titleWrap.appendChild(el('span', { className: 'status-tag', textContent: prov }));
    }

    var body = el('div', { className: 'explanation-body', hidden: !expanded });
    if (q.explanation && q.explanation.trim().length > 0) {
      body.appendChild(renderMathMarkdown(q.explanation));
    } else {
      body.appendChild(el('span', { textContent: 'Chưa có lời giải.' }));
    }

    var toggleBtn = el('button', {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      'aria-expanded': expanded ? 'true' : 'false',
      textContent: expanded ? 'Thu gọn lời giải' : 'Xem lời giải',
      onClick: function () {
        expanded = !expanded;
        body.hidden = !expanded;
        toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        toggleBtn.textContent = expanded ? 'Thu gọn lời giải' : 'Xem lời giải';
      },
    });

    header.appendChild(titleWrap);
    header.appendChild(toggleBtn);
    panel.appendChild(header);
    panel.appendChild(body);
    return panel;
  }

  function renderQuestionItem(opts) {
    var Constants = MLLab.Constants;
    var Grading = MLLab.Grading;
    var q = opts.question;
    var record = opts.record;
    var reviewMode = Boolean(opts.reviewMode);
    var practiceMode = Boolean(opts.practiceMode);
    var practiceChecked = practiceMode && Boolean(record && record.practiceChecked);
    var showFeedback = reviewMode || practiceChecked;
    var disabled = Boolean(opts.disabled) || practiceChecked;
    var gradeResult =
      opts.gradeResult ||
      (practiceChecked ? Grading.gradeQuestion(q, record ? record.committed : null) : null);

    var article = el('article', {
      id: 'question-' + (q.index + 1),
      'data-question-index': q.index,
      className: 'question-block',
      'aria-labelledby': 'q-heading-' + q.id,
    });

    var refs = {};

    // Header
    var header = el('header', { className: 'question-header' });
    var titleGroup = el('div', { className: 'question-title-group' });
    titleGroup.appendChild(
      el('h2', {
        id: 'q-heading-' + q.id,
        tabindex: '-1',
        className: 'question-number',
        textContent: 'Câu ' + (q.index + 1),
      }),
    );
    titleGroup.appendChild(
      el('span', {
        className: 'question-type-label',
        textContent: Constants.TYPE_LABELS_VI[q.type] || q.type,
      }),
    );
    if (reviewMode) {
      titleGroup.appendChild(
        el('span', {
          className: 'question-type-label',
          textContent: '• ' + (Constants.TOPIC_LABELS_VI[q.topic] || q.topic),
        }),
      );
    }
    if (typeof q.points === 'number') {
      titleGroup.appendChild(
        el('span', { className: 'question-type-label', textContent: '• ' + q.points + ' điểm' }),
      );
    }

    var metaGroup = el('div', { className: 'question-meta-group' });
    if (!reviewMode && !practiceMode) {
      refs.stateBadge = el('span', { className: 'status-tag' });
      metaGroup.appendChild(refs.stateBadge);
    } else if (practiceMode && !practiceChecked) {
      refs.stateBadge = el('span', {
        className: 'status-tag',
        textContent: record && record.practiceCheckCount > 0 ? 'Đang làm lại' : 'Chưa kiểm tra',
      });
      metaGroup.appendChild(refs.stateBadge);
    } else if (showFeedback && gradeResult) {
      var rCls =
        gradeResult.status === 'correct'
          ? 'status-tag status-correct'
          : gradeResult.status === 'incorrect'
            ? 'status-tag status-incorrect'
            : gradeResult.status === 'unanswered'
              ? 'status-tag status-draft'
              : 'status-tag';
      metaGroup.appendChild(
        el('span', { className: rCls, textContent: REVIEW_LABELS[gradeResult.status] }),
      );
    }

    if (!reviewMode && opts.onToggleFlag) {
      refs.flagBtn = el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: function () {
          opts.onToggleFlag(q.id);
        },
      });
      metaGroup.appendChild(refs.flagBtn);
    } else if (reviewMode && record && record.flagged) {
      metaGroup.appendChild(
        el('span', { className: 'status-tag status-draft', textContent: '⚑ Đã đánh dấu' }),
      );
    }

    header.appendChild(titleGroup);
    header.appendChild(metaGroup);
    article.appendChild(header);

    if (q.needs_review) {
      article.appendChild(
        el('div', { className: 'notice notice-warning', role: 'note' }, [
          el('strong', { textContent: 'Câu cần kiểm tra dữ liệu: ' }),
          q.review_note || 'Dữ liệu trích xuất từ đề gốc có thể bị thiếu hoặc che khuất.',
        ]),
      );
    }

    article.appendChild(renderMathMarkdown(q.question));

    if (q.has_image && q.images && q.images.length > 0) {
      var imgWrap = el('div', { className: 'question-images' });
      for (var im = 0; im < q.images.length; im += 1) {
        (function (imgPath) {
          var safeSrc = resolveSafeImageSrc(imgPath);
          if (!safeSrc) {
            imgWrap.appendChild(
              el('div', {
                className: 'notice notice-warning',
                textContent: 'Không tải được hình ảnh đính kèm: ' + imgPath,
              }),
            );
            return;
          }
          var imgBtn = el('button', {
            type: 'button',
            className: 'question-image-btn',
            'aria-label': 'Phóng to hình ảnh câu ' + (q.index + 1),
            onClick: function () {
              openImageZoom(safeSrc, 'Hình minh họa câu ' + (q.index + 1));
            },
          });
          imgBtn.appendChild(
            el('img', {
              src: safeSrc,
              alt: 'Hình minh họa câu ' + (q.index + 1),
              onError: function () {
                imgBtn.replaceWith(
                  el('div', {
                    className: 'notice notice-warning',
                    textContent: 'Không tải được hình ảnh đính kèm: ' + imgPath,
                  }),
                );
              },
            }),
          );
          imgWrap.appendChild(imgBtn);
        })(q.images[im]);
      }
      article.appendChild(imgWrap);
    }

    // Answer input area
    var displayValue = showFeedback
      ? record
        ? record.committed
        : null
      : record
        ? record.draft
        : null;
    var hasKey = q.correct_answers && q.correct_answers.length > 0;
    var keySet = new Set(q.correct_answers || []);

    if (q.type === 'unknown') {
      article.appendChild(
        el('div', { className: 'notice notice-warning', role: 'note' }, [
          el('strong', { textContent: 'Chưa xác định dạng câu hỏi: ' }),
          'Dữ liệu câu hỏi chưa đủ thông tin để xác định loại điều khiển nhập đáp án. Bạn có thể bỏ qua câu này.',
        ]),
      );
    } else if (q.type === 'short_answer') {
      var inputId = 'sa-' + q.id + (reviewMode ? '-rev' : '');
      var field = el('div', { className: 'field' });
      field.appendChild(
        el('label', {
          for: inputId,
          className: 'field-label',
          textContent: 'Đáp án của bạn (điền số hoặc giá trị ngắn)',
        }),
      );
      var textInput = el('input', {
        id: inputId,
        type: 'text',
        className: 'input',
        value: typeof displayValue === 'string' ? displayValue : '',
        disabled: disabled || reviewMode,
        readOnly: reviewMode || practiceChecked,
        placeholder: 'Nhập kết quả...',
        onInput: function (e) {
          if (opts.onDraftChange) opts.onDraftChange(e.target.value);
        },
      });
      field.appendChild(textInput);
      if (showFeedback && hasKey) {
        field.appendChild(
          el('div', { className: 'notice notice-info' }, [
            el('strong', { textContent: 'Đáp án tham chiếu: ' }),
            q.correct_answers.join(', '),
          ]),
        );
      }
      article.appendChild(field);
    } else if (!q.options || q.options.length === 0) {
      article.appendChild(
        el('div', {
          className: 'notice notice-warning',
          role: 'note',
          textContent: 'Câu hỏi chưa có danh sách lựa chọn đầy đủ trong dữ liệu gốc.',
        }),
      );
    } else {
      var isMultiple = q.type === 'multiple_choice';
      var selectedSet = new Set(
        Array.isArray(displayValue)
          ? displayValue
          : typeof displayValue === 'string' && displayValue
            ? [displayValue]
            : [],
      );

      var fieldset = el('fieldset', {
        className: 'options-fieldset',
        disabled: disabled || reviewMode,
      });
      fieldset.appendChild(
        el('legend', {
          className: 'visually-hidden',
          textContent: 'Các lựa chọn cho câu hỏi ' + (q.index + 1),
        }),
      );

      var inputName = 'q-' + q.id + (reviewMode ? '-rev' : '');

      for (var o = 0; o < q.options.length; o += 1) {
        (function (opt) {
          var optId = inputName + '-opt-' + opt.id;
          var isSelected = selectedSet.has(opt.id);
          var isSelectedCorrect = showFeedback && hasKey && isSelected && keySet.has(opt.id);
          var isMissedCorrect = showFeedback && hasKey && !isSelected && keySet.has(opt.id);
          var isWrongSelected = showFeedback && hasKey && isSelected && !keySet.has(opt.id);

          var row = el('label', {
            for: optId,
            className: 'option-row',
            'data-correct': isSelectedCorrect || (isMissedCorrect && !isMultiple) ? 'true' : undefined,
            'data-missed': isMissedCorrect && isMultiple ? 'true' : undefined,
            'data-incorrect': isWrongSelected ? 'true' : undefined,
          });

          var control = el('input', {
            id: optId,
            type: isMultiple ? 'checkbox' : 'radio',
            name: inputName,
            value: opt.id,
            checked: isSelected,
            disabled: disabled || reviewMode,
            className: 'option-control',
            onChange: function () {
              if (disabled || reviewMode || !opts.onDraftChange) return;
              if (isMultiple) {
                var nextSet = new Set();
                var checkedInputs = fieldset.querySelectorAll('input[type="checkbox"]:checked');
                for (var ci = 0; ci < checkedInputs.length; ci += 1) {
                  nextSet.add(checkedInputs[ci].value);
                }
                var ordered = q.options
                  .map(function (item) {
                    return item.id;
                  })
                  .filter(function (idVal) {
                    return nextSet.has(idVal);
                  });
                opts.onDraftChange(ordered.length > 0 ? ordered : null);
              } else {
                opts.onDraftChange(opt.id);
              }
            },
          });

          row.appendChild(control);
          row.appendChild(el('span', { className: 'option-id', textContent: opt.id + '.' }));
          var contentWrap = el('span', { className: 'option-content' });
          contentWrap.appendChild(renderMathMarkdown(opt.text));
          row.appendChild(contentWrap);

          if (showFeedback && isSelectedCorrect) {
            row.appendChild(
              el('span', { className: 'status-tag status-correct', textContent: 'Đáp án đúng' }),
            );
          } else if (showFeedback && isMissedCorrect) {
            row.appendChild(
              el('span', {
                className: 'status-tag status-correct',
                textContent: isMultiple ? 'Đáp án đúng – chưa chọn' : 'Đáp án đúng',
              }),
            );
          } else if (showFeedback && isWrongSelected) {
            row.appendChild(
              el('span', { className: 'status-tag status-incorrect', textContent: 'Bạn chọn – sai' }),
            );
          } else if (showFeedback && isSelected && !hasKey) {
            row.appendChild(
              el('span', { className: 'status-tag status-submitted', textContent: 'Đã chọn' }),
            );
          }

          fieldset.appendChild(row);
        })(q.options[o]);
      }

      article.appendChild(fieldset);
    }

    // Practice Mode actions & feedback
    if (practiceMode) {
      var pActions = el('div', { className: 'question-actions' });
      var pBtns = el('div', { className: 'question-actions-buttons' });

      if (!practiceChecked && q.type !== 'unknown') {
        pBtns.appendChild(
          el('button', {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            disabled: Boolean(opts.disabled),
            textContent: 'Kiểm tra đáp án',
            onClick: function () {
              if (opts.onCheckAnswer) opts.onCheckAnswer(q.id);
            },
          }),
        );
        if (opts.onClear) {
          pBtns.appendChild(
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-sm',
              disabled: Boolean(opts.disabled),
              textContent: 'Xóa lựa chọn',
              onClick: function () {
                opts.onClear(q.id);
              },
            }),
          );
        }
      } else if (practiceChecked) {
        pBtns.appendChild(
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: Boolean(opts.disabled),
            textContent: 'Làm lại câu này',
            onClick: function () {
              if (opts.onRetryQuestion) opts.onRetryQuestion(q.id);
            },
          }),
        );
      }

      pActions.appendChild(pBtns);
      if (record && record.practiceCheckCount > 1) {
        var firstLbl =
          record.firstCheckStatus === 'correct'
            ? 'Đúng'
            : record.firstCheckStatus === 'incorrect'
              ? 'Sai'
              : 'Chưa có khóa';
        pActions.appendChild(
          el('span', {
            className: 'question-status-note',
            textContent:
              'Lần kiểm tra thứ ' + record.practiceCheckCount + ' • Lần đầu: ' + firstLbl,
          }),
        );
      }
      article.appendChild(pActions);

      if (practiceChecked && gradeResult) {
        if (gradeResult.status === 'ungradable') {
          article.appendChild(
            el('div', { className: 'notice notice-warning', role: 'note' }, [
              el('strong', { textContent: 'Chưa thể kiểm tra đáp án: ' }),
              'Câu hỏi này chưa có đáp án chuẩn hoặc chưa có quy tắc chấm tự động (không tính là sai).',
            ]),
          );
        } else {
          var fbCls =
            gradeResult.status === 'correct' ? 'notice notice-info' : 'notice notice-error';
          var fbMsg =
            gradeResult.status === 'correct'
              ? '✓ Chính xác!'
              : gradeResult.status === 'unanswered'
                ? '✗ Bạn chưa chọn hoặc nhập đáp án trước khi kiểm tra.'
                : '✗ Chưa chính xác.';
          article.appendChild(el('div', { className: fbCls, textContent: fbMsg }));
        }
        if (hasKey || (q.explanation && q.explanation.trim().length > 0)) {
          article.appendChild(renderExplanationPanel(q, true));
        }
      }

      if (!practiceChecked) {
        updateQuestionItemState(refs, record, Boolean(opts.disabled));
      } else if (refs.flagBtn) {
        var isFlaggedNow = Boolean(record && record.flagged);
        refs.flagBtn.setAttribute('aria-pressed', isFlaggedNow ? 'true' : 'false');
        refs.flagBtn.textContent = isFlaggedNow ? '⚑ Đã đánh dấu' : '⚐ Đánh dấu';
      }
    }

    // Exam Mode per-question MOOC action bar (never reveals answers!)
    if (!practiceMode && !reviewMode && q.type !== 'unknown') {
      var actionsBar = el('div', { className: 'question-actions' });
      var btnsGroup = el('div', { className: 'question-actions-buttons' });

      if (opts.onSaveDraftBtn) {
        btnsGroup.appendChild(
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: disabled,
            textContent: 'Lưu nháp',
            onClick: function () {
              opts.onSaveDraftBtn(q.id);
            },
          }),
        );
      }

      if (opts.onCommit) {
        refs.commitBtn = el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          textContent: 'Nộp câu',
          onClick: function () {
            opts.onCommit(q.id);
          },
        });
        btnsGroup.appendChild(refs.commitBtn);
      }

      if (opts.onClear) {
        refs.clearBtn = el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          textContent: 'Xóa lựa chọn',
          onClick: function () {
            opts.onClear(q.id);
          },
        });
        btnsGroup.appendChild(refs.clearBtn);
      }

      refs.statusNote = el('span', { className: 'question-status-note' });
      actionsBar.appendChild(btnsGroup);
      actionsBar.appendChild(refs.statusNote);
      article.appendChild(actionsBar);
    }

    if (reviewMode) {
      article.appendChild(renderExplanationPanel(q, true));
    }

    if (!reviewMode && !practiceMode) {
      updateQuestionItemState(refs, record, disabled);
    }

    return {
      element: article,
      updateState: function (nextRecord, nextDisabled) {
        updateQuestionItemState(refs, nextRecord, Boolean(nextDisabled));
      },
      syncInputFromRecord: function (nextRecord) {
        var val = nextRecord ? nextRecord.draft : null;
        if (q.type === 'short_answer') {
          var inp = article.querySelector('input[type="text"]');
          if (inp && document.activeElement !== inp) {
            inp.value = typeof val === 'string' ? val : '';
          }
        } else {
          var sel = new Set(
            Array.isArray(val) ? val : typeof val === 'string' && val ? [val] : [],
          );
          var boxes = article.querySelectorAll('input[type="radio"], input[type="checkbox"]');
          for (var bi = 0; bi < boxes.length; bi += 1) {
            boxes[bi].checked = sel.has(boxes[bi].value);
          }
        }
      },
    };
  }

  MLLab.Renderer = {
    el: el,
    resolveSafeImageSrc: resolveSafeImageSrc,
    renderMathMarkdown: renderMathMarkdown,
    openModalDialog: openModalDialog,
    renderQuestionItem: renderQuestionItem,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MLLab.Renderer;
  }
})(typeof window !== 'undefined' ? window : globalThis);
