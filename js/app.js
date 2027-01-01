(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  var appState = {
    bank: null,
    bankError: null,
    attempts: [],
    activeCleanups: [],
  };

  function registerCleanup(fn) {
    if (typeof fn === 'function') {
      appState.activeCleanups.push(fn);
    }
  }

  function runCleanups() {
    while (appState.activeCleanups.length > 0) {
      var fn = appState.activeCleanups.pop();
      try {
        fn();
      } catch (_err) {
        // ignore cleanup errors
      }
    }
  }

  function announce(msg) {
    var live = document.getElementById('live-announcer');
    if (live) {
      live.textContent = '';
      window.setTimeout(function () {
        live.textContent = msg;
      }, 30);
    }
  }

  function navigate(hashPath) {
    var target = hashPath.indexOf('#') === 0 ? hashPath : '#' + hashPath;
    if (window.location.hash === target) {
      renderRoute();
    } else {
      window.location.hash = target;
    }
  }

  function reconcileAttempts() {
    var Storage = MLLab.Storage;
    var Engine = MLLab.Engine;
    return Storage.listAttempts().then(function (stored) {
      var now = Date.now();
      var nextList = [];
      var chain = Promise.resolve();

      stored.forEach(function (att) {
        if (att.status === 'active' && typeof att.deadlineAt === 'number' && now >= att.deadlineAt) {
          var expired = Engine.finishAttempt(att, 'expired', now);
          nextList.push(expired);
          chain = chain.then(function () {
            return Storage.saveAttempt(expired, att.revision).catch(function () {});
          });
        } else {
          nextList.push(att);
        }
      });

      return chain.then(function () {
        appState.attempts = nextList;
        return nextList;
      });
    });
  }

  function renderAppShell(title, activeNav, contentEl) {
    var el = MLLab.Renderer.el;
    document.title = title + ' | ML Lab – Luyện thi HUST';

    var shell = el('div', { className: 'app-shell' });
    shell.appendChild(
      el('a', {
        href: '#main-content',
        className: 'skip-link visually-hidden',
        textContent: 'Chuyển đến nội dung chính',
      }),
    );

    var header = el('header', { className: 'app-header' });
    var headerInner = el('div', { className: 'app-header-inner' });

    var brand = el('a', { href: '#/exams', className: 'brand-link' }, [
      el('span', { className: 'brand-name', textContent: 'ML Lab – Luyện thi' }),
      el('span', {
        className: 'brand-subtitle',
        textContent: 'Nhập môn Học máy và Khai phá dữ liệu',
      }),
    ]);

    var nav = el('nav', { className: 'main-nav', 'aria-label': 'Điều hướng chính' }, [
      el('a', {
        href: '#/exams',
        className: 'nav-link',
        'aria-current': activeNav === 'exams' ? 'page' : undefined,
        textContent: 'Kho đề',
      }),
      el('a', {
        href: '#/history',
        className: 'nav-link',
        'aria-current': activeNav === 'history' ? 'page' : undefined,
        textContent: 'Lịch sử',
      }),
    ]);

    headerInner.appendChild(brand);
    headerInner.appendChild(nav);
    header.appendChild(headerInner);
    shell.appendChild(header);

    var main = el('main', { id: 'main-content', className: 'app-main', tabindex: '-1' });
    main.appendChild(contentEl);
    shell.appendChild(main);

    shell.appendChild(
      el('footer', {
        className: 'app-footer',
        textContent:
          'ML Lab – Ứng dụng luyện tập không chính thức môn Nhập môn Học máy và Khai phá dữ liệu (IT3190 / IT3191E). Thời lượng và quy tắc chấm là cấu hình luyện tập, không đại diện cho quy định thi chính thức của HUST.',
      }),
    );

    var rootEl = document.getElementById('app-root');
    rootEl.replaceChildren(shell);
  }

  /* ==================== 1. DASHBOARD (#/exams) ==================== */
  function renderDashboard() {
    var el = MLLab.Renderer.el;
    var Engine = MLLab.Engine;
    var bank = appState.bank;
    var container = el('div');

    container.appendChild(el('h1', { textContent: 'Kho đề Học máy và Khai phá dữ liệu' }));
    container.appendChild(
      el('p', {
        style: 'color: var(--text-muted); margin-bottom: 20px;',
        textContent:
          'Chọn đề thi gốc theo từng kỳ tại HUST hoặc tạo đề mô phỏng bằng Stratified Random Sampling.',
      }),
    );

    if (appState.bankError) {
      container.appendChild(
        el('div', { className: 'notice notice-error', role: 'alert' }, [
          el('strong', { textContent: 'Lỗi nạp dữ liệu: ' }),
          appState.bankError,
        ]),
      );
      renderAppShell('Kho đề thi', 'exams', container);
      return;
    }

    // Active attempt resume banner
    var activeAttempt = appState.attempts.find(function (a) {
      return a.status === 'active';
    });
    if (activeAttempt) {
      var timeInfo =
        activeAttempt.hasTimer === false || typeof activeAttempt.deadlineAt !== 'number'
          ? 'Chế độ luyện tập (không giới hạn thời gian)'
          : 'Còn ' +
            Engine.formatHMS(Math.ceil(Engine.getRemainingMs(activeAttempt.deadlineAt) / 1000));
      var resumeBanner = el('div', {
        className: 'notice notice-info',
        style:
          'margin-bottom: 20px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;',
      });
      resumeBanner.appendChild(
        el('span', {}, [
          el('strong', { textContent: 'Đang làm dở: ' }),
          activeAttempt.title + ' • ',
          el('strong', { textContent: timeInfo }),
        ]),
      );
      resumeBanner.appendChild(
        el('a', {
          href: '#/attempt/' + activeAttempt.id,
          className: 'btn btn-primary btn-sm',
          textContent: 'Tiếp tục làm bài',
        }),
      );
      container.appendChild(resumeBanner);
    }

    // Vertical list section: Mock row + Source rows
    var mockSection = el('div', { className: 'list-section' });
    mockSection.appendChild(
      el('div', { className: 'list-row' }, [
        el('div', { className: 'list-row-main' }, [
          el('div', { className: 'list-row-title', textContent: 'Tạo đề mô phỏng HUST' }),
          el('div', {
            className: 'list-row-meta',
            textContent:
              'Lấy mẫu ngẫu nhiên phân tầng theo cơ cấu topic đề thật, đa dạng tag, chống trùng lặp (' +
              bank.questions.length +
              ' câu trong ngân hàng)',
          }),
        ]),
        el('div', { className: 'list-row-actions' }, [
          el('a', {
            href: '#/mock/new',
            className: 'btn btn-primary',
            textContent: 'Cấu hình đề',
          }),
        ]),
      ]),
    );
    container.appendChild(mockSection);

    // Filter header
    var currentFilter = 'all';
    var headerRow = el('div', { className: 'section-header-row' });
    var sectionTitle = el('h2', {
      style: 'margin: 0;',
      textContent: 'Đề theo kỳ (' + bank.sources.length + ')',
    });
    var filterGroup = el('div', {
      className: 'filter-group',
      role: 'group',
      'aria-label': 'Lọc theo loại kỳ thi',
    });

    var listContainer = el('div', { className: 'list-section' });

    var latestBySource = new Map();
    for (var a = 0; a < appState.attempts.length; a += 1) {
      var att = appState.attempts[a];
      if (att.mode === 'original' && att.source && !latestBySource.has(att.source)) {
        latestBySource.set(att.source, att);
      }
    }

    var renderRows = function () {
      var filtered = bank.sources.filter(function (s) {
        return currentFilter === 'all' || s.examType === currentFilter;
      });
      sectionTitle.textContent = 'Đề theo kỳ (' + filtered.length + ')';
      var rows = filtered.map(function (src) {
        var metaParts = [
          src.examType === 'midterm' ? 'Giữa kỳ' : 'Cuối kỳ',
          src.totalQuestions + ' câu',
          Math.round(src.defaultDurationSeconds / 60) + ' phút (đề xuất)',
        ];
        if (src.gradableCount > 0) {
          metaParts.push(src.gradableCount + '/' + src.totalQuestions + ' có đáp án');
        } else {
          metaParts.push('Chưa có khóa đáp án');
        }

        var mainDiv = el('div', { className: 'list-row-main' }, [
          el('div', { className: 'list-row-title', textContent: src.label }),
          el('div', { className: 'list-row-meta', textContent: metaParts.join(' • ') }),
        ]);

        if (src.needsReviewCount > 0) {
          mainDiv.appendChild(
            el('div', {
              className: 'list-row-meta',
              style: 'color: var(--warning); margin-top: 2px;',
              textContent:
                'Lưu ý: Có ' + src.needsReviewCount + ' câu cần kiểm tra dữ liệu gốc.',
            }),
          );
        }

        var latest = latestBySource.get(src.source);
        if (latest) {
          var latestText =
            latest.status === 'active'
              ? 'Đang làm dở'
              : latest.result && latest.result.scoreOn10 !== null
                ? latest.result.scoreOn10 + '/10'
                : 'Đã nộp ' +
                  (latest.result ? latest.result.submittedCount : 0) +
                  '/' +
                  latest.questions.length +
                  ' câu';
          mainDiv.appendChild(
            el('div', {
              className: 'list-row-meta',
              style: 'margin-top: 2px;',
              textContent: 'Lần gần nhất: ' + latestText,
            }),
          );
        }

        return el('div', { className: 'list-row' }, [
          mainDiv,
          el('div', { className: 'list-row-actions' }, [
            el('a', {
              href: '#/exams/' + encodeURIComponent(src.source),
              className: 'btn btn-secondary',
              textContent: 'Mở đề',
            }),
          ]),
        ]);
      });

      listContainer.replaceChildren.apply(listContainer, rows);
    };

    var filters = [
      { id: 'all', label: 'Tất cả' },
      { id: 'final', label: 'Cuối kỳ' },
      { id: 'midterm', label: 'Giữa kỳ' },
    ];
    var filterBtns = [];
    filters.forEach(function (f) {
      var btn = el('button', {
        type: 'button',
        className: 'filter-btn',
        'aria-pressed': f.id === currentFilter ? 'true' : 'false',
        textContent: f.label,
        onClick: function () {
          currentFilter = f.id;
          filterBtns.forEach(function (b) {
            b.setAttribute('aria-pressed', b.dataset.filter === currentFilter ? 'true' : 'false');
          });
          renderRows();
        },
      });
      btn.dataset.filter = f.id;
      filterBtns.push(btn);
      filterGroup.appendChild(btn);
    });

    headerRow.appendChild(sectionTitle);
    headerRow.appendChild(filterGroup);
    container.appendChild(headerRow);
    renderRows();
    container.appendChild(listContainer);

    renderAppShell('Kho đề thi', 'exams', container);
  }

  /* ==================== 2. MOCK BUILDER (#/mock/new) ==================== */
  function renderMockBuilder() {
    var el = MLLab.Renderer.el;
    var Constants = MLLab.Constants;
    var Generator = MLLab.Generator;
    var Storage = MLLab.Storage;
    var bank = appState.bank;

    var config = Storage.loadMockConfig();
    if (!config.seed) {
      config.seed = Generator.generateRandomSeed();
    }

    var container = el('div');
    container.appendChild(
      el('nav', { className: 'breadcrumb', 'aria-label': 'Đường dẫn' }, [
        el('a', { href: '#/exams', textContent: 'Kho đề' }),
        el('span', { 'aria-hidden': 'true', textContent: '/' }),
        el('span', { 'aria-current': 'page', textContent: 'Tạo đề mô phỏng' }),
      ]),
    );
    container.appendChild(el('h1', { textContent: 'Tạo đề mô phỏng HUST' }));
    container.appendChild(
      el('p', {
        style: 'color: var(--text-muted); margin-bottom: 20px;',
        textContent:
          'Cấu hình lấy mẫu ngẫu nhiên phân tầng theo cơ cấu topic của đề thi thật và đa dạng hóa theo tag.',
      }),
    );

    var formPanel = el('section', { className: 'flat-panel', style: 'margin-bottom: 24px;' });
    formPanel.appendChild(el('h2', { textContent: '1. Tham số sinh đề' }));

    var grid = el('div', { className: 'form-grid' });
    var previewContainer = el('section', { className: 'flat-panel' });

    function updatePreview() {
      var preview = Generator.generateMockExam(config, bank);
      previewContainer.replaceChildren();

      previewContainer.appendChild(
        el('h2', {
          textContent:
            '2. Xem trước cơ cấu đề (' + preview.actualCount + '/' + preview.requestedCount + ' câu)',
        }),
      );
      previewContainer.appendChild(
        el('p', {
          style: 'font-size: 0.9rem; color: var(--text-muted);',
          textContent:
            'Kỳ tham chiếu: ' +
            (preview.referenceSources.join(', ') || '—') +
            ' • Có đáp án chuẩn: ' +
            preview.gradableCount +
            '/' +
            preview.actualCount,
        }),
      );

      for (var w = 0; w < preview.warnings.length; w += 1) {
        previewContainer.appendChild(
          el('div', {
            className: 'notice notice-warning',
            role: 'note',
            style: 'margin-bottom: 10px;',
            textContent: preview.warnings[w].message,
          }),
        );
      }

      var tableWrap = el('div', {
        tabindex: '0',
        role: 'region',
        'aria-label': 'Bảng phân bổ câu hỏi theo nhóm kiến thức',
        className: 'table-wrapper',
      });
      var table = el('table', { className: 'data-table' });
      table.appendChild(
        el('thead', {}, [
          el('tr', {}, [
            el('th', { scope: 'col', textContent: 'Nhóm kiến thức (Stratum)' }),
            el('th', { scope: 'col', textContent: 'Quota mục tiêu' }),
            el('th', { scope: 'col', textContent: 'Thực tế' }),
          ]),
        ]),
      );
      var tbody = el('tbody');
      for (var s = 0; s < Constants.STRATUM_ORDER.length; s += 1) {
        var sId = Constants.STRATUM_ORDER[s];
        var tVal = preview.targetDistribution[sId] || 0;
        var aVal = preview.actualStratumDistribution[sId] || 0;
        if (tVal === 0 && aVal === 0) continue;
        tbody.appendChild(
          el('tr', {}, [
            el('td', { textContent: Constants.STRATUM_LABELS_VI[sId] }),
            el('td', { textContent: String(tVal) }),
            el('td', { textContent: String(aVal) }),
          ]),
        );
      }
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      previewContainer.appendChild(tableWrap);

      var typeList = Object.entries(preview.actualTypeDistribution)
        .map(function (entry) {
          return (Constants.TYPE_LABELS_VI[entry[0]] || entry[0]) + ': ' + entry[1];
        })
        .join(' • ');
      if (typeList) {
        previewContainer.appendChild(
          el('p', {
            style: 'font-size: 0.88rem; color: var(--text-muted); margin-bottom: 16px;',
            textContent: 'Hình thức câu hỏi: ' + typeList,
          }),
        );
      }

      var footerActions = el('div', {
        style: 'display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px;',
      });
      footerActions.appendChild(
        el('a', { href: '#/exams', className: 'btn btn-secondary', textContent: 'Quay lại Kho đề' }),
      );
      footerActions.appendChild(
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          disabled: preview.actualCount === 0,
          textContent: 'Tiếp tục đến chi tiết đề →',
          onClick: function () {
            Storage.saveMockConfig(config);
            navigate('#/mock/detail');
          },
        }),
      );
      previewContainer.appendChild(footerActions);
    }

    // Exam type select
    var examTypeSelect = el('select', { id: 'mock-exam-type', className: 'select' }, [
      el('option', { value: 'final', textContent: 'Cuối kỳ (Final)' }),
      el('option', { value: 'midterm', textContent: 'Giữa kỳ (Midterm)' }),
    ]);
    examTypeSelect.value = config.examType;

    var durationInput = el('input', {
      id: 'mock-duration',
      type: 'number',
      min: '5',
      max: '180',
      className: 'input',
      value: String(Math.round(config.durationSeconds / 60)),
      onChange: function (e) {
        config.durationSeconds = Math.max(5, Number(e.target.value) || 60) * 60;
      },
    });

    var countInput = el('input', {
      id: 'mock-count',
      type: 'number',
      min: '5',
      max: '150',
      className: 'input',
      value: String(config.questionCount),
      onChange: function (e) {
        config.questionCount = Math.max(1, Math.min(150, Number(e.target.value) || 40));
        updatePreview();
      },
    });

    var blueprintSelect = el('select', { id: 'mock-bp-mode', className: 'select' }, [
      el('option', { value: 'latest_reliable', textContent: 'Đề gần nhất cùng loại (mặc định)' }),
      el('option', { value: 'average_same_type', textContent: 'Trung bình tỷ lệ các kỳ cùng loại' }),
      el('option', { value: 'specific_source', textContent: 'Chọn một kỳ cụ thể' }),
    ]);
    blueprintSelect.value = config.blueprintMode;

    var refField = el('div', { className: 'field' });
    var refSelect = el('select', { id: 'mock-ref-source', className: 'select' });
    bank.blueprints.forEach(function (bp) {
      refSelect.appendChild(
        el('option', {
          value: bp.source,
          textContent:
            bp.source +
            ' (' +
            (bp.exam_type === 'midterm' ? 'Giữa kỳ' : 'Cuối kỳ') +
            ' – ' +
            bp.total_questions +
            ' câu)',
        }),
      );
    });
    if (config.referenceSource) refSelect.value = config.referenceSource;
    refSelect.addEventListener('change', function (e) {
      config.referenceSource = e.target.value;
      updatePreview();
    });
    refField.appendChild(
      el('label', { for: 'mock-ref-source', className: 'field-label', textContent: 'Kỳ tham chiếu cụ thể' }),
    );
    refField.appendChild(refSelect);
    refField.hidden = config.blueprintMode !== 'specific_source';

    blueprintSelect.addEventListener('change', function (e) {
      config.blueprintMode = e.target.value;
      if (config.blueprintMode === 'specific_source' && !config.referenceSource) {
        config.referenceSource = refSelect.value;
      }
      refField.hidden = config.blueprintMode !== 'specific_source';
      updatePreview();
    });

    var scopeSelect = el('select', { id: 'mock-pool-scope', className: 'select' }, [
      el('option', { value: 'same_exam_type', textContent: 'Chỉ các đề cùng loại kỳ thi (mặc định)' }),
      el('option', { value: 'all_sources', textContent: 'Mở rộng ra toàn bộ ngân hàng' }),
    ]);
    scopeSelect.value = config.poolScope;
    scopeSelect.addEventListener('change', function (e) {
      config.poolScope = e.target.value;
      updatePreview();
    });

    examTypeSelect.addEventListener('change', function (e) {
      config.examType = e.target.value;
      config.durationSeconds = Constants.DEFAULT_DURATION_SECONDS[config.examType];
      durationInput.value = String(Math.round(config.durationSeconds / 60));
      updatePreview();
    });

    var policySelect = el('select', { id: 'mock-policy', className: 'select' }, [
      el('option', {
        value: 'manual_per_question',
        textContent: 'MOOC nghiêm ngặt (chỉ chấm câu đã bấm Nộp câu)',
      }),
      el('option', {
        value: 'auto_commit_on_finish',
        textContent: 'Tự chốt các nháp khi kết thúc bài thi',
      }),
    ]);
    policySelect.value = config.submissionPolicy;
    policySelect.addEventListener('change', function (e) {
      config.submissionPolicy = e.target.value;
    });

    var seedInput = el('input', {
      id: 'mock-seed',
      type: 'text',
      className: 'input',
      style: 'flex: 1;',
      value: config.seed || '',
      onChange: function (e) {
        config.seed = e.target.value;
        updatePreview();
      },
    });

    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', { for: 'mock-exam-type', className: 'field-label', textContent: 'Loại kỳ thi' }),
        examTypeSelect,
      ]),
    );
    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', { for: 'mock-count', className: 'field-label', textContent: 'Số câu hỏi (N)' }),
        countInput,
      ]),
    );
    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', {
          for: 'mock-bp-mode',
          className: 'field-label',
          textContent: 'Cơ cấu tham chiếu (Blueprint)',
        }),
        blueprintSelect,
      ]),
    );
    grid.appendChild(refField);
    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', {
          for: 'mock-pool-scope',
          className: 'field-label',
          textContent: 'Phạm vi nguồn câu hỏi',
        }),
        scopeSelect,
      ]),
    );
    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', {
          for: 'mock-duration',
          className: 'field-label',
          textContent: 'Thời lượng luyện tập (phút)',
        }),
        durationInput,
        el('span', {
          className: 'field-hint',
          textContent: 'Cấu hình luyện tập, không phải quy định thời lượng chính thức của HUST.',
        }),
      ]),
    );
    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', {
          for: 'mock-policy',
          className: 'field-label',
          textContent: 'Chính sách nộp câu hỏi',
        }),
        policySelect,
      ]),
    );
    grid.appendChild(
      el('div', { className: 'field' }, [
        el('label', { for: 'mock-seed', className: 'field-label', textContent: 'Seed tái tạo đề' }),
        el('div', { style: 'display: flex; gap: 8px;' }, [
          seedInput,
          el('button', {
            type: 'button',
            className: 'btn btn-secondary',
            textContent: 'Đổi seed',
            onClick: function () {
              config.seed = Generator.generateRandomSeed();
              seedInput.value = config.seed;
              updatePreview();
            },
          }),
        ]),
      ]),
    );

    formPanel.appendChild(grid);

    var checksWrap = el('div', { style: 'margin-top: 14px; display: flex; flex-direction: column; gap: 6px;' });
    var onlyGradableCb = el('input', {
      type: 'checkbox',
      checked: Boolean(config.onlyGradable),
      onChange: function (e) {
        config.onlyGradable = e.target.checked;
        updatePreview();
      },
    });
    checksWrap.appendChild(
      el('label', { className: 'checkbox-row' }, [
        onlyGradableCb,
        el('span', { textContent: 'Chỉ chọn câu đã có đáp án chuẩn để chấm điểm' }),
      ]),
    );

    var shuffleOptsCb = el('input', {
      type: 'checkbox',
      checked: Boolean(config.shuffleOptions),
      onChange: function (e) {
        config.shuffleOptions = e.target.checked;
        updatePreview();
      },
    });
    checksWrap.appendChild(
      el('label', { className: 'checkbox-row' }, [
        shuffleOptsCb,
        el('span', { textContent: 'Xáo trộn thứ tự lựa chọn (bỏ qua câu phụ thuộc thứ tự A/B/C)' }),
      ]),
    );
    formPanel.appendChild(checksWrap);

    container.appendChild(formPanel);
    updatePreview();
    container.appendChild(previewContainer);

    renderAppShell('Tạo đề mô phỏng HUST', 'exams', container);
  }

  /* ==================== 3. EXAM DETAIL (#/exams/:source or #/mock/detail) ==================== */
  function renderExamDetail(source, isMock) {
    var el = MLLab.Renderer.el;
    var Constants = MLLab.Constants;
    var Generator = MLLab.Generator;
    var Storage = MLLab.Storage;
    var bank = appState.bank;

    var sourceSummary = !isMock
      ? bank.sources.find(function (s) {
          return s.source === source;
        })
      : null;

    if (!isMock && !sourceSummary) {
      var errWrap = el('div', {}, [
        el('div', {
          className: 'notice notice-error',
          textContent: 'Không tìm thấy mã kỳ thi "' + source + '" trong ngân hàng.',
        }),
        el('p', { style: 'margin-top: 16px;' }, [
          el('a', { href: '#/exams', className: 'btn btn-secondary', textContent: 'Quay lại Kho đề' }),
        ]),
      ]);
      renderAppShell('Không tìm thấy đề', 'exams', errWrap);
      return;
    }

    var mockConfig = isMock ? Storage.loadMockConfig() : null;
    var mockPreview = isMock ? Generator.generateMockExam(mockConfig, bank) : null;
    var pageTitle = isMock ? 'Đề mô phỏng HUST' : sourceSummary.label;

    var activeAttempt = appState.attempts.find(function (a) {
      if (a.status !== 'active') return false;
      if (isMock) return a.mode === 'mock';
      return a.mode === 'original' && a.source === source;
    });
    var latestFinished = appState.attempts.find(function (a) {
      if (a.status === 'active') return false;
      if (isMock) return a.mode === 'mock';
      return a.mode === 'original' && a.source === source;
    });

    var container = el('div');
    container.appendChild(
      el('nav', { className: 'breadcrumb', 'aria-label': 'Đường dẫn' }, [
        el('a', { href: '#/exams', textContent: 'Kho đề' }),
        el('span', { 'aria-hidden': 'true', textContent: '/' }),
        el('span', { 'aria-current': 'page', textContent: pageTitle }),
      ]),
    );

    container.appendChild(el('h1', { textContent: pageTitle }));
    var totalCount = isMock ? mockPreview.actualCount : sourceSummary.totalQuestions;
    var durationMin = Math.round(
      (isMock ? mockConfig.durationSeconds : sourceSummary.defaultDurationSeconds) / 60,
    );
    var examTypeLabel =
      (isMock ? mockConfig.examType : sourceSummary.examType) === 'midterm' ? 'Giữa kỳ' : 'Cuối kỳ';

    container.appendChild(
      el('p', {
        style: 'color: var(--text-muted); margin-bottom: 16px;',
        textContent:
          'Môn: Nhập môn Học máy và Khai phá dữ liệu (IT3190 / IT3191E) • ' +
          examTypeLabel +
          ' • ' +
          totalCount +
          ' câu • ' +
          durationMin +
          ' phút (cấu hình luyện tập)',
      }),
    );

    if (!isMock && sourceSummary.needsReviewCount > 0) {
      container.appendChild(
        el('div', { className: 'notice notice-warning', role: 'note', style: 'margin-bottom: 16px;' }, [
          'Đề gốc có ',
          el('strong', { textContent: String(sourceSummary.needsReviewCount) }),
          ' câu được đánh dấu cần kiểm tra dữ liệu (bị che khuất hoặc cắt mép trong PDF gốc). Hệ thống vẫn giữ đầy đủ trong đề gốc.',
        ]),
      );
    }

    if (isMock && mockPreview) {
      for (var w = 0; w < mockPreview.warnings.length; w += 1) {
        container.appendChild(
          el('div', {
            className: 'notice notice-warning',
            role: 'note',
            style: 'margin-bottom: 12px;',
            textContent: mockPreview.warnings[w].message,
          }),
        );
      }

      var quotaSection = el('div', { className: 'flat-panel', style: 'margin-bottom: 20px;' });
      quotaSection.appendChild(el('h2', { textContent: 'Cơ cấu đề mô phỏng đã chọn' }));
      quotaSection.appendChild(
        el('p', {
          style: 'font-size: 0.9rem; color: var(--text-muted);',
          textContent:
            'Seed: ' +
            mockPreview.seed +
            ' • Kỳ tham chiếu: ' +
            (mockPreview.referenceSources.join(', ') || '—'),
        }),
      );
      var tWrap = el('div', {
        tabindex: '0',
        role: 'region',
        'aria-label': 'Bảng quota đề mô phỏng',
        className: 'table-wrapper',
      });
      var tbl = el('table', { className: 'data-table' });
      tbl.appendChild(
        el('thead', {}, [
          el('tr', {}, [
            el('th', { scope: 'col', textContent: 'Nhóm kiến thức' }),
            el('th', { scope: 'col', textContent: 'Quota mục tiêu' }),
            el('th', { scope: 'col', textContent: 'Thực tế' }),
          ]),
        ]),
      );
      var tb = el('tbody');
      Constants.STRATUM_ORDER.forEach(function (sId) {
        var tV = mockPreview.targetDistribution[sId] || 0;
        var aV = mockPreview.actualStratumDistribution[sId] || 0;
        if (tV === 0 && aV === 0) return;
        tb.appendChild(
          el('tr', {}, [
            el('td', { textContent: Constants.STRATUM_LABELS_VI[sId] }),
            el('td', { textContent: String(tV) }),
            el('td', { textContent: String(aV) }),
          ]),
        );
      });
      tbl.appendChild(tb);
      tWrap.appendChild(tbl);
      quotaSection.appendChild(tWrap);
      quotaSection.appendChild(
        el('a', {
          href: '#/mock/new',
          className: 'btn btn-secondary btn-sm',
          textContent: 'Điều chỉnh cấu hình',
        }),
      );
      container.appendChild(quotaSection);
    }

    // Minimalist MOOC single item: "Bài thi thử"
    var unitList = el('div', { className: 'list-section' });
    var unitStatus = activeAttempt
      ? 'Bạn đang có một lượt làm bài chưa kết thúc.'
      : latestFinished
        ? 'Lần gần nhất: ' +
          (latestFinished.result && latestFinished.result.scoreOn10 !== null
            ? latestFinished.result.scoreOn10 + '/10'
            : 'Đã nộp ' +
              (latestFinished.result ? latestFinished.result.submittedCount : 0) +
              '/' +
              latestFinished.questions.length +
              ' câu')
        : 'Chưa có lượt làm bài nào cho đề này.';

    var unitActions = el('div', { className: 'list-row-actions' });
    if (latestFinished && !activeAttempt) {
      unitActions.appendChild(
        el('a', {
          href: '#/result/' + latestFinished.id,
          className: 'btn btn-secondary',
          textContent: 'Xem kết quả lần trước',
        }),
      );
    }
    if (activeAttempt) {
      unitActions.appendChild(
        el('a', {
          href: '#/attempt/' + activeAttempt.id,
          className: 'btn btn-primary',
          textContent: 'Tiếp tục bài thi',
        }),
      );
    } else {
      unitActions.appendChild(
        el('a', {
          href: '#/start/' + (isMock ? 'mock' : encodeURIComponent(source)),
          className: 'btn btn-primary',
          textContent: 'Vào bài thi',
        }),
      );
    }

    unitList.appendChild(
      el('div', { className: 'list-row' }, [
        el('div', { className: 'list-row-main' }, [
          el('div', { className: 'list-row-title', textContent: 'Bài thi thử' }),
          el('div', { className: 'list-row-meta', textContent: unitStatus }),
        ]),
        unitActions,
      ]),
    );
    container.appendChild(unitList);

    renderAppShell(pageTitle, 'exams', container);
  }

  /* ==================== 4. PREFLIGHT (#/start/:examKey) ==================== */
  function renderPreflight(examKey) {
    var el = MLLab.Renderer.el;
    var Generator = MLLab.Generator;
    var Engine = MLLab.Engine;
    var Storage = MLLab.Storage;
    var bank = appState.bank;

    var isMock = examKey === 'mock';
    var mockConfig = isMock ? Storage.loadMockConfig() : null;
    var sourceSummary = !isMock
      ? bank.sources.find(function (s) {
          return s.source === examKey;
        })
      : null;

    if (!isMock && !sourceSummary) {
      renderAppShell(
        'Không tìm thấy đề',
        'exams',
        el('div', {}, [
          el('div', { className: 'notice notice-error', textContent: 'Không tìm thấy đề thi.' }),
          el('p', { style: 'margin-top: 16px;' }, [
            el('a', { href: '#/exams', className: 'btn btn-secondary', textContent: 'Quay lại Kho đề' }),
          ]),
        ]),
      );
      return;
    }

    var preview = isMock ? Generator.generateMockExam(mockConfig, bank) : null;
    var title = isMock
      ? 'Đề mô phỏng HUST (' + (mockConfig.examType === 'midterm' ? 'Giữa kỳ' : 'Cuối kỳ') + ')'
      : sourceSummary.label;
    var totalQuestions = isMock ? preview.actualCount : sourceSummary.totalQuestions;
    var gradableCount = isMock ? preview.gradableCount : sourceSummary.gradableCount;

    var durationMinutes = Math.round(
      (isMock ? mockConfig.durationSeconds : sourceSummary.defaultDurationSeconds) / 60,
    );
    var submissionPolicy = isMock ? mockConfig.submissionPolicy : 'manual_per_question';
    var studyMode = isMock && mockConfig.studyMode === 'practice' ? 'practice' : 'exam';
    var practiceTimerEnabled = Boolean(isMock && mockConfig.practiceTimerEnabled);

    var container = el('div');
    container.appendChild(
      el('nav', { className: 'breadcrumb', 'aria-label': 'Đường dẫn' }, [
        el('a', { href: '#/exams', textContent: 'Kho đề' }),
        el('span', { 'aria-hidden': 'true', textContent: '/' }),
        el('a', {
          href: isMock ? '#/mock/detail' : '#/exams/' + encodeURIComponent(examKey),
          textContent: title,
        }),
        el('span', { 'aria-hidden': 'true', textContent: '/' }),
        el('span', { 'aria-current': 'page', textContent: 'Chuẩn bị làm bài' }),
      ]),
    );

    var panel = el('div', { className: 'flat-panel', style: 'max-width: 780px; margin: 0 auto;' });
    panel.appendChild(el('h1', { textContent: 'Hướng dẫn trước khi bắt đầu' }));
    panel.appendChild(
      el('p', { style: 'color: var(--text-muted);' }, [
        'Đề thi: ',
        el('strong', { textContent: title }),
        ' • Số lượng: ',
        el('strong', { textContent: totalQuestions + ' câu' }),
      ]),
    );

    if (!Storage.isPersistent()) {
      panel.appendChild(
        el('div', { className: 'notice notice-warning', role: 'note', style: 'margin-bottom: 14px;' }, [
          el('strong', { textContent: 'Cảnh báo lưu trữ: ' }),
          'Trình duyệt hiện đang chặn cả IndexedDB và localStorage trên đường dẫn file:// này. Tiến độ chỉ lưu trong bộ nhớ tạm và sẽ mất nếu bạn tải lại trang. Bạn có thể dùng chức năng Xuất JSON ở trang Lịch sử.',
        ]),
      );
    }

    if (gradableCount < totalQuestions) {
      panel.appendChild(
        el('div', { className: 'notice notice-warning', role: 'note', style: 'margin-bottom: 14px;' }, [
          el('strong', { textContent: 'Lưu ý về đáp án chuẩn: ' }),
          'Hiện có ',
          el('strong', { textContent: gradableCount + '/' + totalQuestions }),
          ' câu đã có đáp án chuẩn để chấm điểm tự động. Các câu còn lại sẽ được đánh dấu chưa có khóa chấm (không tính là sai).',
        ]),
      );
    }

    // Study mode selector (Exam Mode vs Practice Mode)
    panel.appendChild(el('h2', { textContent: 'Chọn chế độ làm bài' }));
    var modeWrap = el('div', { className: 'mode-selector', role: 'radiogroup', 'aria-label': 'Chế độ làm bài' });
    var examRulesBox = el('div');
    var formGrid = el('div', { className: 'form-grid', style: 'margin-bottom: 20px;' });
    var practiceTimerRow = el('div', { style: 'margin-bottom: 16px;' });
    var durField = el('div', { className: 'field' });
    var polField = el('div', { className: 'field' });

    var examRadio = el('input', {
      type: 'radio',
      name: 'pf-study-mode',
      value: 'exam',
      checked: studyMode === 'exam',
    });
    var practiceRadio = el('input', {
      type: 'radio',
      name: 'pf-study-mode',
      value: 'practice',
      checked: studyMode === 'practice',
    });

    var examOptionLabel = el('label', {
      className: 'mode-option',
      'data-selected': studyMode === 'exam' ? 'true' : undefined,
    }, [
      examRadio,
      el('div', {}, [
        el('strong', { textContent: 'Chế độ thi thử (Exam Mode)' }),
        el('div', {
          className: 'field-hint',
          textContent: 'Có đồng hồ đếm ngược, nộp từng câu, ẩn đáp án/lời giải cho đến khi kết thúc.',
        }),
      ]),
    ]);

    var practiceOptionLabel = el('label', {
      className: 'mode-option',
      'data-selected': studyMode === 'practice' ? 'true' : undefined,
    }, [
      practiceRadio,
      el('div', {}, [
        el('strong', { textContent: 'Chế độ luyện tập (Practice Mode)' }),
        el('div', {
          className: 'field-hint',
          textContent: 'Có nút "Kiểm tra đáp án" sau mỗi câu, xem ngay đúng/sai, lời giải chi tiết và làm lại.',
        }),
      ]),
    ]);

    var syncModeUI = function () {
      examOptionLabel.setAttribute('data-selected', studyMode === 'exam' ? 'true' : 'false');
      practiceOptionLabel.setAttribute('data-selected', studyMode === 'practice' ? 'true' : 'false');

      if (studyMode === 'exam') {
        practiceTimerRow.hidden = true;
        durField.hidden = false;
        polField.hidden = false;
        examRulesBox.replaceChildren(
          el('h2', { textContent: 'Quy tắc phòng thi mô phỏng' }),
          el('ul', { style: 'padding-left: 20px; margin-bottom: 20px;' }, [
            el('li', {
              textContent:
                'Đồng hồ bắt đầu đếm ngược khi bạn bấm "Bắt đầu làm bài" và không dừng lại khi tải lại trang hoặc chuyển tab.',
            }),
            el('li', {
              textContent:
                'Không tiết lộ đáp án đúng, sai hay lời giải trong quá trình làm bài.',
            }),
            el('li', {
              textContent:
                'Khi hết giờ, bài làm tự động khóa và kết thúc với dữ liệu đã lưu trước thời điểm hết giờ.',
            }),
            el('li', {
              textContent:
                'Cơ chế nộp bài: Lựa chọn được tự lưu nháp. Ở chế độ MOOC nghiêm ngặt (mặc định), bạn cần bấm "Nộp câu" ở từng câu để đáp án được chấm.',
            }),
          ]),
        );
      } else {
        practiceTimerRow.hidden = false;
        durField.hidden = !practiceTimerEnabled;
        polField.hidden = true;
        examRulesBox.replaceChildren(
          el('h2', { textContent: 'Hướng dẫn chế độ luyện tập' }),
          el('ul', { style: 'padding-left: 20px; margin-bottom: 20px;' }, [
            el('li', {
              textContent:
                'Sau mỗi câu hỏi có nút "Kiểm tra đáp án" để chấm ngay đúng/sai, tô màu các lựa chọn và hiển thị lời giải chi tiết.',
            }),
            el('li', {
              textContent:
                'Bạn có thể thu gọn/mở rộng lời giải và bấm "Làm lại câu này" nhiều lần.',
            }),
            el('li', {
              textContent:
                'Thống kê cuối bài phân biệt rõ kết quả lần trả lời đầu tiên với các lần làm lại.',
            }),
          ]),
        );
      }
    };

    examRadio.addEventListener('change', function () {
      studyMode = 'exam';
      syncModeUI();
    });
    practiceRadio.addEventListener('change', function () {
      studyMode = 'practice';
      syncModeUI();
    });

    modeWrap.appendChild(examOptionLabel);
    modeWrap.appendChild(practiceOptionLabel);
    panel.appendChild(modeWrap);
    panel.appendChild(examRulesBox);

    var practiceTimerCb = el('input', {
      type: 'checkbox',
      checked: practiceTimerEnabled,
      onChange: function (e) {
        practiceTimerEnabled = e.target.checked;
        syncModeUI();
      },
    });
    practiceTimerRow.appendChild(
      el('label', { className: 'checkbox-row' }, [
        practiceTimerCb,
        el('span', { textContent: 'Bật đồng hồ đếm ngược khi luyện tập (tùy chọn)' }),
      ]),
    );
    panel.appendChild(practiceTimerRow);

    var durInput = el('input', {
      id: 'pf-duration',
      type: 'number',
      min: '5',
      max: '240',
      className: 'input',
      value: String(durationMinutes),
      onChange: function (e) {
        durationMinutes = Math.max(5, Math.min(240, Number(e.target.value) || 60));
      },
    });
    var polSelect = el('select', { id: 'pf-policy', className: 'select' }, [
      el('option', {
        value: 'manual_per_question',
        textContent: 'MOOC nghiêm ngặt (chỉ chấm câu đã bấm Nộp câu)',
      }),
      el('option', {
        value: 'auto_commit_on_finish',
        textContent: 'Tự chốt nháp khi kết thúc bài thi',
      }),
    ]);
    polSelect.value = submissionPolicy;
    polSelect.addEventListener('change', function (e) {
      submissionPolicy = e.target.value;
    });

    durField.appendChild(
      el('label', { for: 'pf-duration', className: 'field-label', textContent: 'Thời lượng làm bài (phút)' }),
    );
    durField.appendChild(durInput);
    durField.appendChild(
      el('span', {
        className: 'field-hint',
        textContent: 'Cấu hình luyện tập linh hoạt, không phải quy định thời gian chính thức của HUST.',
      }),
    );

    polField.appendChild(
      el('label', { for: 'pf-policy', className: 'field-label', textContent: 'Chính sách ghi nhận đáp án' }),
    );
    polField.appendChild(polSelect);

    formGrid.appendChild(durField);
    formGrid.appendChild(polField);
    panel.appendChild(formGrid);
    syncModeUI();

    var errNotice = el('div', {
      className: 'notice notice-error',
      role: 'alert',
      hidden: true,
      style: 'margin-bottom: 14px;',
    });
    panel.appendChild(errNotice);

    var startLock = false;
    var startBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      disabled: totalQuestions === 0,
      textContent: 'Bắt đầu làm bài',
      onClick: function () {
        if (startLock) return;
        startLock = true;
        startBtn.disabled = true;
        startBtn.textContent = 'Đang khởi tạo bài thi...';
        errNotice.hidden = true;

        var hasTimer = studyMode === 'exam' || practiceTimerEnabled;
        var durationSeconds = hasTimer ? Math.max(5, Math.min(240, durationMinutes || 60)) * 60 : 0;
        var attempt;

        if (isMock) {
          var effectiveConfig = Object.assign({}, mockConfig, {
            studyMode: studyMode,
            practiceTimerEnabled: practiceTimerEnabled,
            durationSeconds: durationSeconds || mockConfig.durationSeconds,
            submissionPolicy: submissionPolicy,
          });
          var gen = Generator.generateMockExam(effectiveConfig, bank);
          attempt = Engine.createAttempt({
            title:
              'Đề mô phỏng HUST (' +
              (effectiveConfig.examType === 'midterm' ? 'Giữa kỳ' : 'Cuối kỳ') +
              ')',
            mode: 'mock',
            studyMode: studyMode,
            hasTimer: hasTimer,
            examType: effectiveConfig.examType,
            seed: gen.seed,
            referenceSources: gen.referenceSources,
            generationConfig: effectiveConfig,
            targetDistribution: gen.targetDistribution,
            actualDistribution: {
              stratum: gen.actualStratumDistribution,
              topic: gen.actualTopicDistribution,
              tag: gen.actualTagDistribution,
              type: gen.actualTypeDistribution,
            },
            generationWarnings: gen.warnings,
            bankVersion: bank.bankVersion,
            durationSeconds: durationSeconds,
            submissionPolicy: submissionPolicy,
            questions: gen.questions,
          });
        } else {
          var qs = Generator.selectOriginalExam(bank, sourceSummary.source);
          attempt = Engine.createAttempt({
            title: sourceSummary.label,
            mode: 'original',
            studyMode: studyMode,
            hasTimer: hasTimer,
            examType: sourceSummary.examType,
            source: sourceSummary.source,
            bankVersion: bank.bankVersion,
            durationSeconds: durationSeconds,
            submissionPolicy: submissionPolicy,
            questions: qs,
          });
        }

        Storage.saveAttempt(attempt)
          .then(function () {
            return reconcileAttempts();
          })
          .then(function () {
            navigate('#/attempt/' + attempt.id);
          })
          .catch(function (err) {
            errNotice.textContent =
              (err && err.message) || 'Không thể khởi tạo bài thi. Vui lòng thử lại.';
            errNotice.hidden = false;
            startLock = false;
            startBtn.disabled = false;
            startBtn.textContent = 'Bắt đầu làm bài';
          });
      },
    });

    panel.appendChild(
      el('div', { style: 'display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;' }, [
        el('a', {
          href: isMock ? '#/mock/detail' : '#/exams/' + encodeURIComponent(examKey),
          className: 'btn btn-secondary',
          textContent: 'Quay lại',
        }),
        startBtn,
      ]),
    );

    container.appendChild(panel);
    renderAppShell('Chuẩn bị: ' + title, 'exams', container);
  }

  /* ==================== 5. EXAM RUNNER (#/attempt/:id) ==================== */
  function renderExamRunner(attemptId) {
    var el = MLLab.Renderer.el;
    var Renderer = MLLab.Renderer;
    var Engine = MLLab.Engine;
    var Storage = MLLab.Storage;

    var rootEl = document.getElementById('app-root');
    rootEl.replaceChildren(
      el('main', { className: 'app-main', textContent: 'Đang khôi phục phiên làm bài...' }),
    );

    Storage.getAttempt(attemptId)
      .then(function (loaded) {
        if (!loaded) {
          renderAppShell(
            'Không tìm thấy bài thi',
            'exams',
            el('div', {}, [
              el('div', { className: 'notice notice-error', textContent: 'Không tìm thấy lượt làm bài này.' }),
              el('p', { style: 'margin-top: 16px;' }, [
                el('a', { href: '#/exams', className: 'btn btn-secondary', textContent: 'Về Kho đề' }),
              ]),
            ]),
          );
          return;
        }

        if (loaded.status !== 'active') {
          navigate('#/result/' + loaded.id);
          return;
        }

        if (typeof loaded.deadlineAt === 'number' && Engine.isDeadlineExpired(loaded.deadlineAt)) {
          var expiredNow = Engine.finishAttempt(loaded, 'expired', Date.now());
          Storage.saveAttempt(expiredNow, loaded.revision)
            .catch(function () {})
            .finally(function () {
              reconcileAttempts().finally(function () {
                navigate('#/result/' + expiredNow.id);
              });
            });
          return;
        }

        mountRunnerUI(loaded);
      })
      .catch(function (err) {
        renderAppShell(
          'Lỗi mở bài thi',
          'exams',
          el('div', {
            className: 'notice notice-error',
            textContent: (err && err.message) || 'Lỗi đọc dữ liệu lượt thi.',
          }),
        );
      });
  }

  function mountRunnerUI(initialAttempt) {
    var el = MLLab.Renderer.el;
    var Renderer = MLLab.Renderer;
    var Engine = MLLab.Engine;
    var Storage = MLLab.Storage;

    var attempt = initialAttempt;
    var isPractice = attempt.studyMode === 'practice';
    var hasTimer = attempt.hasTimer !== false && typeof attempt.deadlineAt === 'number';
    var activeIndex = 0;
    var navFilter = 'all';
    var finishLock = false;
    var announcedMilestones = new Set();
    var questionControllers = new Map();
    var navCellsByIndex = new Map();
    var mobileDrawerCtrl = null;

    document.title =
      (isPractice ? 'Luyện tập: ' : 'Đang thi: ') + attempt.title + ' | ML Lab';

    var shell = el('div', { className: 'app-shell' });
    shell.appendChild(
      el('a', {
        href: '#main-content',
        className: 'skip-link visually-hidden',
        textContent: 'Chuyển đến câu hỏi',
      }),
    );

    // Sticky Toolbar
    var toolbar = el('header', { className: 'exam-toolbar' });
    var toolbarInner = el('div', { className: 'exam-toolbar-inner' });

    var progressBadge = el('span', { className: 'status-tag' });
    var saveStatusEl = el('span', { style: 'font-size: 0.84rem; color: var(--text-muted);' });
    var timerEl = el('div', { className: 'timer-display' });
    var timerText = el('span');
    timerEl.appendChild(el('span', { 'aria-hidden': 'true', textContent: '⏱' }));
    timerEl.appendChild(timerText);

    var openSubmitDialogFn;
    var openLeaveDialogFn;
    var openMobileDrawerFn;

    toolbarInner.appendChild(
      el('div', { className: 'exam-toolbar-left' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          textContent: '← Kho đề',
          onClick: function () {
            openLeaveDialogFn();
          },
        }),
        el('span', { className: 'exam-toolbar-title', textContent: attempt.title }),
      ]),
    );

    toolbarInner.appendChild(
      el('div', { className: 'exam-toolbar-right' }, [
        isPractice ? el('span', { className: 'status-tag status-submitted', textContent: 'Luyện tập' }) : null,
        progressBadge,
        saveStatusEl,
        timerEl,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm mobile-drawer-trigger',
          textContent: 'Danh sách câu',
          onClick: function () {
            openMobileDrawerFn();
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          textContent: isPractice ? 'Kết thúc luyện tập' : 'Kết thúc bài thi',
          onClick: function () {
            openSubmitDialogFn();
          },
        }),
      ]),
    );
    toolbar.appendChild(toolbarInner);
    shell.appendChild(toolbar);

    // Sync --exam-toolbar-height dynamically via ResizeObserver so jumped headings are NEVER occluded!
    var syncToolbarHeight = function () {
      var h = toolbar.getBoundingClientRect().height;
      if (h > 0) {
        document.documentElement.style.setProperty('--exam-toolbar-height', Math.ceil(h) + 'px');
      }
    };
    syncToolbarHeight();
    if (typeof ResizeObserver !== 'undefined') {
      var ro = new ResizeObserver(syncToolbarHeight);
      ro.observe(toolbar);
      registerCleanup(function () {
        ro.disconnect();
      });
    }

    // Save Error Banner (hidden unless storage write fails)
    var saveErrorBanner = el('div', {
      style: 'max-width: var(--max-width); margin: 12px auto 0; padding: 0 16px; width: 100%;',
      hidden: true,
    });
    var saveErrorMsgSpan = el('span');
    saveErrorBanner.appendChild(
      el('div', { className: 'notice notice-error', role: 'alert' }, [
        el(
          'div',
          { style: 'display: flex; justify-content: space-between; align-items: center; gap: 12px;' },
          [
            saveErrorMsgSpan,
            el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              textContent: 'Thử lưu lại',
              onClick: function () {
                saveStatusEl.textContent = 'Đang lưu...';
                Storage.saveAttempt(attempt)
                  .then(function () {
                    saveErrorBanner.hidden = true;
                    saveStatusEl.textContent = '✓ Đã lưu';
                  })
                  .catch(function () {
                    saveStatusEl.textContent = 'Lỗi lưu';
                  });
              },
            }),
          ],
        ),
      ]),
    );
    shell.appendChild(saveErrorBanner);

    // Main 2-column layout: LEFT compact navigator + RIGHT flat question stream
    var main = el('main', { id: 'main-content', className: 'exam-layout', tabindex: '-1' });
    var navAside = el('aside', { className: 'exam-nav-col', 'aria-label': 'Điều hướng câu hỏi' });
    var questionsCol = el('section', {
      className: 'exam-questions-col',
      'aria-label': 'Nội dung câu hỏi',
    });
    questionsCol.appendChild(el('h1', { className: 'visually-hidden', textContent: attempt.title }));

    function computeNavStats() {
      var submitted = 0;
      var draftOrDirty = 0;
      var flagged = 0;
      var checked = 0;
      var firstCorrect = 0;
      for (var i = 0; i < attempt.questions.length; i += 1) {
        var rec = attempt.answers[attempt.questions[i].id];
        var st = Engine.getQuestionAnswerState(rec);
        if (st === 'submitted') submitted += 1;
        else if (st === 'draft' || st === 'dirty_after_submit') draftOrDirty += 1;
        if (rec && rec.flagged) flagged += 1;
        if (rec && rec.practiceChecked) checked += 1;
        if (rec && rec.firstCheckStatus === 'correct') firstCorrect += 1;
      }
      return {
        total: attempt.questions.length,
        submitted: submitted,
        draftOrDirty: draftOrDirty,
        unanswered: attempt.questions.length - submitted - draftOrDirty,
        flagged: flagged,
        checked: checked,
        firstCorrect: firstCorrect,
      };
    }

    function jumpToQuestion(index) {
      var cardEl = document.getElementById('question-' + (index + 1));
      if (!cardEl) return;
      syncToolbarHeight();
      var prefersReduced =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      cardEl.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
      var heading = cardEl.querySelector('h2');
      if (heading) heading.focus({ preventScroll: true });
      activeIndex = index;
      updateNavigatorUI();
    }

    function buildNavigatorContent(onAfterSelect) {
      var wrap = el('div', { style: 'display: flex; flex-direction: column; gap: 12px;' });
      var stats = computeNavStats();

      wrap.appendChild(
        el('div', { style: 'font-size: 0.86rem; color: var(--text-muted);' }, [
          el('div', {}, [
            isPractice ? 'Đã kiểm tra: ' : 'Đã nộp: ',
            el('strong', {
              textContent: (isPractice ? stats.checked : stats.submitted) + '/' + stats.total,
            }),
          ]),
          el('div', {
            textContent: isPractice
              ? 'Đúng lần đầu: ' + stats.firstCorrect + ' • Đánh dấu: ' + stats.flagged
              : 'Nháp: ' + stats.draftOrDirty + ' • Đánh dấu: ' + stats.flagged,
          }),
        ]),
      );

      var filterRow = el('div', {
        className: 'filter-group',
        role: 'group',
        'aria-label': 'Lọc danh sách câu hỏi',
      });
      var filterDefs = isPractice
        ? [
            { id: 'all', label: 'Tất cả' },
            { id: 'unchecked', label: 'Chưa kiểm tra' },
            { id: 'incorrect', label: 'Câu sai' },
            { id: 'flagged', label: 'Đánh dấu' },
          ]
        : [
            { id: 'all', label: 'Tất cả' },
            { id: 'unsubmitted', label: 'Chưa nộp' },
            { id: 'flagged', label: 'Đánh dấu' },
          ];
      filterDefs.forEach(function (f) {
        filterRow.appendChild(
          el('button', {
            type: 'button',
            className: 'filter-btn',
            style: 'min-height: 30px; padding: 2px 8px; font-size: 0.8rem;',
            'aria-pressed': navFilter === f.id ? 'true' : 'false',
            textContent: f.label,
            onClick: function () {
              navFilter = f.id;
              updateNavigatorUI();
              if (mobileDrawerCtrl) {
                mobileDrawerCtrl.refresh();
              }
            },
          }),
        );
      });
      wrap.appendChild(filterRow);

      var nextUnsub = attempt.questions.find(function (q) {
        var rec = attempt.answers[q.id];
        if (q.index <= activeIndex) return false;
        return isPractice
          ? !(rec && rec.practiceChecked)
          : Engine.getQuestionAnswerState(rec) !== 'submitted';
      });
      if (!nextUnsub) {
        nextUnsub = attempt.questions.find(function (q) {
          var rec = attempt.answers[q.id];
          return isPractice
            ? !(rec && rec.practiceChecked)
            : Engine.getQuestionAnswerState(rec) !== 'submitted';
        });
      }
      if (nextUnsub) {
        wrap.appendChild(
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            textContent:
              (isPractice ? 'Câu chưa kiểm tra (' : 'Câu chưa nộp (') +
              (nextUnsub.index + 1) +
              ')',
            onClick: function () {
              jumpToQuestion(nextUnsub.index);
              if (onAfterSelect) onAfterSelect();
            },
          }),
        );
      }

      var grid = el('div', { className: 'nav-grid', role: 'navigation', 'aria-label': 'Số câu hỏi' });
      var filtered = attempt.questions.filter(function (q) {
        var rec = attempt.answers[q.id];
        var st = Engine.getQuestionAnswerState(rec);
        if (navFilter === 'unsubmitted') return st !== 'submitted';
        if (navFilter === 'unchecked') return !(rec && rec.practiceChecked);
        if (navFilter === 'incorrect') return Boolean(rec && rec.practiceChecked && rec.latestCheckStatus === 'incorrect');
        if (navFilter === 'flagged') return Boolean(rec && rec.flagged);
        return true;
      });

      filtered.forEach(function (q) {
        var rec = attempt.answers[q.id];
        var st = Engine.getQuestionAnswerState(rec);
        var isFlagged = Boolean(rec && rec.flagged);
        var practiceStatus =
          isPractice && rec && rec.practiceChecked ? rec.latestCheckStatus : undefined;
        var cell = el('button', {
          type: 'button',
          className: 'nav-cell',
          'data-state': !isPractice ? st : undefined,
          'data-practice-status': practiceStatus,
          'data-active': q.index === activeIndex ? 'true' : undefined,
          'aria-current': q.index === activeIndex ? 'location' : undefined,
          'aria-label': 'Câu ' + (q.index + 1) + (isFlagged ? ', đã đánh dấu' : ''),
          onClick: function () {
            jumpToQuestion(q.index);
            if (onAfterSelect) onAfterSelect();
          },
        });
        cell.appendChild(document.createTextNode(String(q.index + 1)));
        if (isFlagged) {
          cell.appendChild(el('span', { className: 'nav-flag-dot', 'aria-hidden': 'true', textContent: '⚑' }));
        }
        grid.appendChild(cell);
      });

      wrap.appendChild(grid);
      if (filtered.length === 0) {
        wrap.appendChild(
          el('p', {
            style: 'font-size: 0.84rem; color: var(--text-muted); margin: 0;',
            textContent: 'Không có câu nào khớp bộ lọc.',
          }),
        );
      }

      wrap.appendChild(
        el('div', {
          style:
            'font-size: 0.78rem; color: var(--text-muted); border-top: 1px solid var(--border); padding-top: 8px;',
        }, isPractice
          ? [
              el('div', { textContent: '• Xanh lá: Đúng' }),
              el('div', { textContent: '• Đỏ: Sai' }),
              el('div', { textContent: '• Vàng: Chưa có khóa chấm' }),
            ]
          : [
              el('div', { textContent: '• Xanh: Đã nộp' }),
              el('div', { textContent: '• Vàng: Nháp / chưa nộp lại' }),
              el('div', { textContent: '• ⚑: Đánh dấu xem lại' }),
            ]),
      );

      return wrap;
    }

    function updateNavigatorUI() {
      var stats = computeNavStats();
      if (isPractice) {
        progressBadge.textContent = 'Đã kiểm tra ' + stats.checked + '/' + stats.total;
      } else {
        var submittedTotal = attempt.questions.filter(function (q) {
          var st = Engine.getQuestionAnswerState(attempt.answers[q.id]);
          return st === 'submitted' || st === 'dirty_after_submit';
        }).length;
        progressBadge.textContent = 'Đã nộp ' + submittedTotal + '/' + stats.total;
      }

      navAside.replaceChildren(
        el('h2', { style: 'font-size: 0.95rem; margin-bottom: 10px;', textContent: 'Câu hỏi' }),
        buildNavigatorContent(),
      );
    }

    function mutateAndSave(mutator, rerenderQuestionId) {
      if (attempt.status !== 'active' || (hasTimer && Engine.isDeadlineExpired(attempt.deadlineAt))) {
        return;
      }
      var prevRevision = attempt.revision;
      attempt = mutator(attempt);

      if (rerenderQuestionId) {
        var targetQ = attempt.questions.find(function (item) {
          return item.id === rerenderQuestionId;
        });
        var oldCtrl = questionControllers.get(rerenderQuestionId);
        if (targetQ && oldCtrl) {
          var newCtrl = buildQuestionController(targetQ);
          oldCtrl.element.replaceWith(newCtrl.element);
          questionControllers.set(rerenderQuestionId, newCtrl);
        }
      } else {
        attempt.questions.forEach(function (q) {
          var ctrl = questionControllers.get(q.id);
          if (ctrl) {
            ctrl.updateState(attempt.answers[q.id], false);
          }
        });
      }
      updateNavigatorUI();

      saveStatusEl.textContent = 'Đang lưu...';
      saveErrorBanner.hidden = true;

      Storage.saveAttempt(attempt, prevRevision)
        .then(function () {
          saveStatusEl.textContent = '✓ Đã lưu nháp';
        })
        .catch(function (err) {
          if (err && err.name === 'RevisionConflictError') {
            Storage.getAttempt(attempt.id).then(function (latest) {
              if (latest) {
                if (latest.status !== 'active') {
                  navigate('#/result/' + latest.id);
                  return;
                }
                attempt = latest;
                attempt.questions.forEach(function (q) {
                  var c = questionControllers.get(q.id);
                  if (c) {
                    c.syncInputFromRecord(attempt.answers[q.id]);
                    c.updateState(attempt.answers[q.id], false);
                  }
                });
                updateNavigatorUI();
              }
            });
            saveErrorMsgSpan.textContent =
              'Bài thi vừa được cập nhật ở tab khác. Dữ liệu đã được đồng bộ.';
          } else {
            saveErrorMsgSpan.textContent =
              'Lỗi lưu vào bộ nhớ trình duyệt. Hãy bấm Thử lưu lại.';
          }
          saveStatusEl.textContent = 'Lỗi lưu';
          saveErrorBanner.hidden = false;
        });
    }

    function finalizeAttempt(reason) {
      if (finishLock) return;
      finishLock = true;

      Storage.getAttempt(attempt.id)
        .then(function (latest) {
          var base = latest || attempt;
          if (base.status !== 'active' && base.result) {
            return base;
          }
          var finalized = Engine.finishAttempt(base, reason, Date.now());
          return Storage.saveAttempt(finalized, base.revision).then(function () {
            return finalized;
          });
        })
        .then(function (finalized) {
          return reconcileAttempts().then(function () {
            navigate('#/result/' + finalized.id);
          });
        })
        .catch(function () {
          finishLock = false;
          saveErrorMsgSpan.textContent = 'Không thể lưu kết quả bài thi. Vui lòng thử lại.';
          saveErrorBanner.hidden = false;
        });
    }

    function buildQuestionController(q) {
      return Renderer.renderQuestionItem({
        question: q,
        record: attempt.answers[q.id],
        disabled: false,
        reviewMode: false,
        practiceMode: isPractice,
        onDraftChange: function (nextVal) {
          mutateAndSave(function (prev) {
            return Engine.updateDraft(prev, q.id, nextVal);
          });
        },
        onSaveDraftBtn: function () {
          saveStatusEl.textContent = '✓ Đã lưu nháp';
        },
        onCommit: function () {
          mutateAndSave(function (prev) {
            return Engine.commitAnswer(prev, q.id);
          });
        },
        onCheckAnswer: function () {
          mutateAndSave(function (prev) {
            return Engine.checkPracticeAnswer(prev, q.id);
          }, q.id);
        },
        onRetryQuestion: function () {
          mutateAndSave(function (prev) {
            return Engine.retryPracticeQuestion(prev, q.id);
          }, q.id);
        },
        onClear: function () {
          mutateAndSave(function (prev) {
            var next = Engine.clearAnswer(prev, q.id, true);
            var c = questionControllers.get(q.id);
            if (c) c.syncInputFromRecord(next.answers[q.id]);
            return next;
          });
        },
        onToggleFlag: function () {
          mutateAndSave(function (prev) {
            return Engine.toggleFlag(prev, q.id);
          });
        },
      });
    }

    // Build flat question blocks
    attempt.questions.forEach(function (q) {
      var ctrl = buildQuestionController(q);
      questionControllers.set(q.id, ctrl);
      questionsCol.appendChild(ctrl.element);
    });

    // Bottom finish bar
    questionsCol.appendChild(
      el(
        'div',
        {
          className: 'flat-panel flat-panel-muted',
          style: 'display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;',
        },
        [
          el('span', {
            textContent: isPractice
              ? 'Kết thúc phiên luyện tập để xem bảng tổng kết kết quả.'
              : 'Kiểm tra kỹ các câu đã nộp trước khi kết thúc bài thi.',
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            textContent: isPractice ? 'Kết thúc luyện tập' : 'Kết thúc bài thi',
            onClick: function () {
              openSubmitDialogFn();
            },
          }),
        ],
      ),
    );

    main.appendChild(navAside);
    main.appendChild(questionsCol);
    shell.appendChild(main);

    var rootEl = document.getElementById('app-root');
    rootEl.replaceChildren(shell);
    updateNavigatorUI();

    // Dialogs
    openMobileDrawerFn = function () {
      var drawerBody = el('div');
      var refreshDrawer = function () {
        drawerBody.replaceChildren(
          buildNavigatorContent(function () {
            if (mobileDrawerCtrl) mobileDrawerCtrl.close();
          }),
        );
      };
      refreshDrawer();
      var modal = Renderer.openModalDialog({
        title: 'Danh sách câu hỏi',
        body: drawerBody,
        className: 'drawer-dialog',
        actions: [
          {
            label: 'Đóng',
            className: 'btn btn-secondary',
            autofocus: true,
          },
        ],
        onClose: function () {
          mobileDrawerCtrl = null;
        },
      });
      mobileDrawerCtrl = {
        close: modal.close,
        refresh: refreshDrawer,
      };
    };

    openSubmitDialogFn = function () {
      var stats = computeNavStats();
      var body = el('div', { style: 'display: flex; flex-direction: column; gap: 10px;' });
      body.appendChild(
        el('p', {
          style: 'margin: 0;',
          textContent: 'Sau khi kết thúc, bài làm sẽ được khóa lại và chuyển sang màn hình kết quả.',
        }),
      );

      var dirtyAfterSubmit = attempt.questions.filter(function (q) {
        return Engine.getQuestionAnswerState(attempt.answers[q.id]) === 'dirty_after_submit';
      }).length;
      var draftOnly = attempt.questions.filter(function (q) {
        return Engine.getQuestionAnswerState(attempt.answers[q.id]) === 'draft';
      }).length;

      var list = el('ul', { style: 'margin: 0; padding-left: 20px;' }, [
        el('li', { textContent: 'Tổng số câu: ' + stats.total }),
        el('li', { textContent: 'Đã nộp đáp án: ' + stats.submitted }),
        el('li', { textContent: 'Chưa trả lời: ' + stats.unanswered }),
      ]);
      if (draftOnly > 0) {
        list.appendChild(el('li', { textContent: 'Có nháp chưa nộp: ' + draftOnly }));
      }
      if (dirtyAfterSubmit > 0) {
        list.appendChild(
          el('li', { textContent: 'Đã sửa sau khi nộp nhưng chưa nộp lại: ' + dirtyAfterSubmit }),
        );
      }
      body.appendChild(list);

      var hasUncommitted = draftOnly > 0 || dirtyAfterSubmit > 0;
      if (hasUncommitted && attempt.submissionPolicy === 'manual_per_question') {
        body.appendChild(
          el('div', {
            className: 'notice notice-warning',
            role: 'note',
            textContent:
              'Chế độ hiện tại chỉ chấm các câu đã bấm "Nộp câu". Các câu mới chỉ lưu nháp hoặc sửa chưa nộp lại sẽ không được tính vào bản chấm cuối cùng.',
          }),
        );
      } else if (hasUncommitted && attempt.submissionPolicy === 'auto_commit_on_finish') {
        body.appendChild(
          el('div', {
            className: 'notice notice-info',
            role: 'note',
            textContent:
              'Chính sách bài thi đang bật Tự chốt nháp khi kết thúc: các nháp hiện có sẽ tự động được nộp.',
          }),
        );
      }

      Renderer.openModalDialog({
        title: 'Xác nhận kết thúc bài thi',
        body: body,
        actions: [
          {
            label: 'Quay lại bài',
            className: 'btn btn-secondary',
            autofocus: true,
          },
          {
            label:
              attempt.submissionPolicy === 'manual_per_question' && hasUncommitted
                ? 'Kết thúc với đáp án đã nộp'
                : 'Xác nhận kết thúc bài thi',
            className: 'btn btn-primary',
            onClick: function (close) {
              close();
              finalizeAttempt('user_submit');
            },
          },
        ],
      });
    };

    openLeaveDialogFn = function () {
      Renderer.openModalDialog({
        title: 'Rời trang làm bài?',
        body:
          'Lượt làm bài của bạn vẫn được giữ nguyên và đồng hồ vẫn tiếp tục chạy theo thời gian thực. Bạn có thể quay lại bất kỳ lúc nào trước khi hết giờ.',
        actions: [
          {
            label: 'Ở lại làm bài',
            className: 'btn btn-secondary',
            autofocus: true,
          },
          {
            label: 'Về Kho đề',
            className: 'btn btn-primary',
            onClick: function (close) {
              close();
              navigate('#/exams');
            },
          },
        ],
      });
    };

    // Timer loop + visibility/focus check
    var tick = function () {
      if (attempt.status !== 'active') return;
      if (!hasTimer) {
        var elapsedSec = Math.max(0, Math.floor((Date.now() - attempt.startedAt) / 1000));
        timerEl.setAttribute('data-alert', 'normal');
        timerText.textContent = 'Đã học ' + Engine.formatHMS(elapsedSec);
        timerEl.setAttribute('aria-label', 'Thời gian đã luyện tập ' + Engine.formatHMS(elapsedSec));
        return;
      }
      var rem = Engine.getRemainingMs(attempt.deadlineAt);
      var alertLevel = Engine.getTimerAlertLevel(rem, attempt.durationSeconds);
      timerEl.setAttribute('data-alert', alertLevel);
      var sec = Math.ceil(rem / 1000);
      timerText.textContent = Engine.formatHMS(sec);
      timerEl.setAttribute('aria-label', 'Thời gian còn lại ' + Engine.formatHMS(sec));

      if (alertLevel !== 'normal' && !announcedMilestones.has(alertLevel)) {
        announcedMilestones.add(alertLevel);
        if (alertLevel === 'warning_20') announce('Lưu ý: Còn 20% thời gian làm bài.');
        else if (alertLevel === 'warning_5') announce('Cảnh báo: Chỉ còn 5% thời gian làm bài.');
        else if (alertLevel === 'critical_1m') announce('Khẩn cấp: Thời gian làm bài còn dưới 1 phút.');
        else if (alertLevel === 'expired') announce('Đã hết giờ làm bài.');
      }

      if (rem <= 0) {
        finalizeAttempt('expired');
      }
    };

    tick();
    var timerId = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    registerCleanup(function () {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    });

    // Multi-tab sync
    var unsub = Storage.subscribeAttemptUpdates(function (ev) {
      if (ev.attemptId && ev.attemptId !== attempt.id) return;
      Storage.getAttempt(attempt.id).then(function (latest) {
        if (!latest) return;
        if (latest.status !== 'active') {
          navigate('#/result/' + latest.id);
          return;
        }
        attempt = latest;
        attempt.questions.forEach(function (q) {
          var c = questionControllers.get(q.id);
          if (c) {
            c.syncInputFromRecord(attempt.answers[q.id]);
            c.updateState(attempt.answers[q.id], false);
          }
        });
        updateNavigatorUI();
      });
    });
    registerCleanup(unsub);

    // IntersectionObserver scrollspy
    if (typeof IntersectionObserver !== 'undefined') {
      var cards = Array.from(document.querySelectorAll('[data-question-index]'));
      var io = new IntersectionObserver(
        function (entries) {
          var visible = entries
            .filter(function (e) {
              return e.isIntersecting;
            })
            .sort(function (a, b) {
              return a.boundingClientRect.top - b.boundingClientRect.top;
            });
          if (visible.length > 0) {
            var idx = Number(visible[0].target.getAttribute('data-question-index'));
            if (!Number.isNaN(idx) && idx !== activeIndex) {
              activeIndex = idx;
              updateNavigatorUI();
            }
          }
        },
        { rootMargin: '-90px 0px -55% 0px', threshold: 0.05 },
      );
      cards.forEach(function (c) {
        io.observe(c);
      });
      registerCleanup(function () {
        io.disconnect();
      });
    }

    void navCellsByIndex;
  }

  /* ==================== 6. RESULT & REVIEW (#/result/:id) ==================== */
  function renderResult(attemptId) {
    var el = MLLab.Renderer.el;
    var Renderer = MLLab.Renderer;
    var Grading = MLLab.Grading;
    var Engine = MLLab.Engine;
    var Constants = MLLab.Constants;
    var Storage = MLLab.Storage;

    Storage.getAttempt(attemptId).then(function (loaded) {
      if (!loaded) {
        renderAppShell(
          'Không tìm thấy kết quả',
          'history',
          el('div', {}, [
            el('div', { className: 'notice notice-error', textContent: 'Không tìm thấy kết quả bài thi.' }),
            el('p', { style: 'margin-top: 16px;' }, [
              el('a', { href: '#/exams', className: 'btn btn-secondary', textContent: 'Về Kho đề' }),
            ]),
          ]),
        );
        return;
      }

      if (loaded.status === 'active') {
        navigate('#/attempt/' + loaded.id);
        return;
      }

      var attempt = loaded;
      var result = attempt.result || Grading.gradeAttempt(attempt);

      var container = el('div');
      container.appendChild(
        el('nav', { className: 'breadcrumb', 'aria-label': 'Đường dẫn' }, [
          el('a', { href: '#/exams', textContent: 'Kho đề' }),
          el('span', { 'aria-hidden': 'true', textContent: '/' }),
          el('a', { href: '#/history', textContent: 'Lịch sử' }),
          el('span', { 'aria-hidden': 'true', textContent: '/' }),
          el('span', { 'aria-current': 'page', textContent: 'Kết quả' }),
        ]),
      );

      var topRow = el('div', {
        style:
          'display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px;',
      });
      topRow.appendChild(el('h1', { style: 'margin: 0;', textContent: attempt.title }));

      var retryHref =
        attempt.mode === 'mock'
          ? '#/start/mock'
          : '#/start/' + encodeURIComponent(attempt.source);
      var actionBtns = el('div', { style: 'display: flex; flex-wrap: wrap; gap: 8px;' }, [
        el('a', {
          href: retryHref,
          className: 'btn btn-secondary',
          textContent: 'Làm lại',
          onClick: function () {
            if (attempt.mode === 'mock' && attempt.generationConfig) {
              Storage.saveMockConfig(attempt.generationConfig);
            }
          },
        }),
      ]);
      if (attempt.mode === 'mock') {
        actionBtns.appendChild(
          el('a', { href: '#/mock/new', className: 'btn btn-secondary', textContent: 'Tạo đề mới' }),
        );
      }
      actionBtns.appendChild(
        el('a', { href: '#/exams', className: 'btn btn-primary', textContent: 'Về Kho đề' }),
      );
      topRow.appendChild(actionBtns);
      container.appendChild(topRow);

      // Score summary panel
      var summaryPanel = el('section', { className: 'flat-panel', style: 'margin-bottom: 20px;' });
      var scoreHeader = el('div', {
        style: 'display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 16px;',
      });
      var isPracticeResult = attempt.studyMode === 'practice';
      scoreHeader.appendChild(
        el('div', {}, [
          el('div', { style: 'display: flex; align-items: center; gap: 8px; margin-bottom: 4px;' }, [
            el('h2', { style: 'margin: 0;', textContent: 'Tổng kết kết quả' }),
            el('span', {
              className: 'status-tag status-submitted',
              textContent: isPracticeResult ? 'Chế độ luyện tập' : 'Chế độ thi thử',
            }),
          ]),
          el('p', {
            style: 'color: var(--text-muted); margin: 0;',
            textContent:
              'Trạng thái: ' +
              (attempt.status === 'expired'
                ? 'Tự động kết thúc do hết giờ'
                : isPracticeResult
                  ? 'Đã hoàn thành luyện tập'
                  : 'Đã nộp bài') +
              ' • Thời gian: ' +
              Engine.formatHMS(result.durationUsedSeconds),
          }),
        ]),
      );

      var scoreBox = el('div');
      if (result.scoringStatus === 'ungraded_no_keys') {
        scoreBox.appendChild(
          el('div', {
            className: 'status-tag status-draft',
            style: 'font-size: 0.94rem; padding: 6px 12px;',
            textContent: 'Chưa thể chấm điểm – ngân hàng chưa có đáp án',
          }),
        );
      } else {
        scoreBox.appendChild(
          el('div', {
            style: 'font-size: 1.85rem; font-weight: 700; color: var(--accent);',
            textContent: result.scoreOn10 + '/10',
          }),
        );
        scoreBox.appendChild(
          el('div', {
            style: 'font-size: 0.84rem; color: var(--text-muted);',
            textContent:
              result.scoringStatus === 'partial'
                ? 'Điểm trên phần có đáp án (coverage ' +
                  result.gradableCount +
                  '/' +
                  result.totalQuestions +
                  ')'
                : 'Điểm tạm tính (' +
                  result.earnedPoints +
                  '/' +
                  result.gradableMaxPoints +
                  ' điểm quy chuẩn)',
          }),
        );
      }
      scoreHeader.appendChild(scoreBox);
      summaryPanel.appendChild(scoreHeader);

      var metricsGrid = el('div', { className: 'summary-metrics' }, [
        el('div', { className: 'metric-box' }, [
          el('div', { className: 'metric-label', textContent: 'Đã nộp' }),
          el('div', {
            className: 'metric-value',
            textContent: result.submittedCount + '/' + result.totalQuestions,
          }),
        ]),
        el('div', { className: 'metric-box' }, [
          el('div', { className: 'metric-label', textContent: 'Có đáp án chuẩn' }),
          el('div', {
            className: 'metric-value',
            textContent: result.gradableCount + '/' + result.totalQuestions,
          }),
        ]),
        el('div', { className: 'metric-box' }, [
          el('div', { className: 'metric-label', textContent: 'Đúng' }),
          el('div', {
            className: 'metric-value',
            style: 'color: var(--success);',
            textContent: String(result.correctCount),
          }),
        ]),
        el('div', { className: 'metric-box' }, [
          el('div', { className: 'metric-label', textContent: 'Sai' }),
          el('div', {
            className: 'metric-value',
            style: 'color: var(--error);',
            textContent: String(result.incorrectCount),
          }),
        ]),
        el('div', { className: 'metric-box' }, [
          el('div', { className: 'metric-label', textContent: 'Chưa có khóa' }),
          el('div', {
            className: 'metric-value',
            style: 'color: var(--warning);',
            textContent: String(result.ungradableCount),
          }),
        ]),
      ]);
      summaryPanel.appendChild(metricsGrid);

      if (isPracticeResult && result.practiceStats) {
        var ps = result.practiceStats;
        summaryPanel.appendChild(
          el('div', { className: 'notice notice-info', style: 'margin-top: 14px;' }, [
            el('strong', { textContent: 'Thống kê lần trả lời đầu tiên (không bị sai lệch bởi làm lại): ' }),
            'Đã kiểm tra ',
            el('strong', { textContent: ps.checkedCount + '/' + result.totalQuestions }),
            ' câu • Đúng ngay lần đầu: ',
            el('strong', { textContent: String(ps.firstCorrectCount) }),
            ' • Sai lần đầu: ',
            el('strong', { textContent: String(ps.firstIncorrectCount) }),
            ps.firstScoreOn10 !== null
              ? ' • Điểm lần đầu: ' + ps.firstScoreOn10 + '/10'
              : '',
          ]),
        );
      }

      container.appendChild(summaryPanel);

      // Topic stats table
      if (result.topicStats && result.topicStats.length > 0) {
        var topicPanel = el('section', { className: 'flat-panel', style: 'margin-bottom: 20px;' });
        topicPanel.appendChild(el('h3', { textContent: 'Thống kê theo chuyên đề' }));
        var tWrap = el('div', {
          tabindex: '0',
          role: 'region',
          'aria-label': 'Bảng thống kê theo chuyên đề',
          className: 'table-wrapper',
        });
        var tbl = el('table', { className: 'data-table' }, [
          el('thead', {}, [
            el('tr', {}, [
              el('th', { scope: 'col', textContent: 'Chuyên đề' }),
              el('th', { scope: 'col', textContent: 'Số câu' }),
              el('th', { scope: 'col', textContent: 'Có khóa chấm' }),
              el('th', { scope: 'col', textContent: 'Đúng' }),
              el('th', { scope: 'col', textContent: 'Sai' }),
              el('th', { scope: 'col', textContent: 'Tỷ lệ đúng' }),
            ]),
          ]),
        ]);
        var tb = el('tbody');
        result.topicStats.forEach(function (row) {
          tb.appendChild(
            el('tr', {}, [
              el('td', { textContent: row.label }),
              el('td', { textContent: String(row.totalQuestions) }),
              el('td', { textContent: String(row.gradableSampleSize) }),
              el('td', { textContent: String(row.correctCount) }),
              el('td', { textContent: String(row.incorrectCount) }),
              el('td', { textContent: row.accuracyPercent !== null ? row.accuracyPercent + '%' : '—' }),
            ]),
          );
        });
        tbl.appendChild(tb);
        tWrap.appendChild(tbl);
        topicPanel.appendChild(tWrap);
        container.appendChild(topicPanel);
      }

      // Mock target vs actual
      if (attempt.mode === 'mock' && attempt.targetDistribution && attempt.actualDistribution) {
        var mockPanel = el('section', { className: 'flat-panel', style: 'margin-bottom: 24px;' });
        mockPanel.appendChild(el('h3', { textContent: 'Cơ cấu đề mô phỏng (Mục tiêu vs Thực tế)' }));
        if (attempt.seed) {
          mockPanel.appendChild(
            el('p', {
              style: 'font-size: 0.9rem; color: var(--text-muted);',
              textContent:
                'Seed: ' +
                attempt.seed +
                ' • Kỳ tham chiếu: ' +
                ((attempt.referenceSources && attempt.referenceSources.join(', ')) || '—'),
            }),
          );
        }
        var mWrap = el('div', {
          tabindex: '0',
          role: 'region',
          'aria-label': 'Bảng cơ cấu đề mô phỏng',
          className: 'table-wrapper',
        });
        var mTbl = el('table', { className: 'data-table' }, [
          el('thead', {}, [
            el('tr', {}, [
              el('th', { scope: 'col', textContent: 'Nhóm kiến thức' }),
              el('th', { scope: 'col', textContent: 'Quota mục tiêu' }),
              el('th', { scope: 'col', textContent: 'Thực tế' }),
            ]),
          ]),
        ]);
        var mTb = el('tbody');
        Constants.STRATUM_ORDER.forEach(function (sId) {
          var tV = attempt.targetDistribution[sId] || 0;
          var aV = (attempt.actualDistribution.stratum && attempt.actualDistribution.stratum[sId]) || 0;
          if (tV === 0 && aV === 0) return;
          mTb.appendChild(
            el('tr', {}, [
              el('td', { textContent: Constants.STRATUM_LABELS_VI[sId] }),
              el('td', { textContent: String(tV) }),
              el('td', { textContent: String(aV) }),
            ]),
          );
        });
        mTbl.appendChild(mTb);
        mWrap.appendChild(mTbl);
        mockPanel.appendChild(mWrap);
        container.appendChild(mockPanel);
      }

      // Filterable read-only review list
      var reviewFilter = 'all';
      var reviewHeader = el('div', { className: 'section-header-row' });
      var reviewTitle = el('h2', { style: 'margin: 0;' });
      var filterGroup = el('div', {
        className: 'filter-group',
        role: 'group',
        'aria-label': 'Lọc câu xem lại',
      });
      var reviewList = el('div');

      var renderReviewQuestions = function () {
        var filtered = attempt.questions.filter(function (q) {
          var qRes = result.questionResults[q.id];
          if (reviewFilter === 'incorrect') return qRes && qRes.status === 'incorrect';
          if (reviewFilter === 'ungradable') return qRes && qRes.status === 'ungradable';
          if (reviewFilter === 'flagged') {
            return Boolean(attempt.answers[q.id] && attempt.answers[q.id].flagged);
          }
          return true;
        });

        reviewTitle.textContent =
          'Xem lại bài đã làm (' + filtered.length + '/' + attempt.questions.length + ' câu)';
        reviewList.replaceChildren();

        if (filtered.length === 0) {
          reviewList.appendChild(
            el('p', { style: 'color: var(--text-muted);', textContent: 'Không có câu nào khớp bộ lọc.' }),
          );
          return;
        }

        filtered.forEach(function (q) {
          var ctrl = Renderer.renderQuestionItem({
            question: q,
            record: attempt.answers[q.id],
            disabled: true,
            reviewMode: true,
            gradeResult: result.questionResults[q.id],
          });
          reviewList.appendChild(ctrl.element);
        });
      };

      var rFilterBtns = [];
      [
        { id: 'all', label: 'Tất cả' },
        { id: 'incorrect', label: 'Câu sai' },
        { id: 'ungradable', label: 'Chưa có khóa' },
        { id: 'flagged', label: 'Đã đánh dấu' },
      ].forEach(function (f) {
        var btn = el('button', {
          type: 'button',
          className: 'filter-btn',
          'aria-pressed': f.id === reviewFilter ? 'true' : 'false',
          textContent: f.label,
          onClick: function () {
            reviewFilter = f.id;
            rFilterBtns.forEach(function (b) {
              b.setAttribute('aria-pressed', b.dataset.rf === reviewFilter ? 'true' : 'false');
            });
            renderReviewQuestions();
          },
        });
        btn.dataset.rf = f.id;
        rFilterBtns.push(btn);
        filterGroup.appendChild(btn);
      });

      reviewHeader.appendChild(reviewTitle);
      reviewHeader.appendChild(filterGroup);
      container.appendChild(reviewHeader);
      renderReviewQuestions();
      container.appendChild(reviewList);

      renderAppShell('Kết quả: ' + attempt.title, 'history', container);
    });
  }

  /* ==================== 7. HISTORY & BACKUP (#/history) ==================== */
  function renderHistory() {
    var el = MLLab.Renderer.el;
    var Renderer = MLLab.Renderer;
    var Storage = MLLab.Storage;
    var BankLoader = MLLab.BankLoader;

    var container = el('div');
    container.appendChild(
      el('nav', { className: 'breadcrumb', 'aria-label': 'Đường dẫn' }, [
        el('a', { href: '#/exams', textContent: 'Kho đề' }),
        el('span', { 'aria-hidden': 'true', textContent: '/' }),
        el('span', { 'aria-current': 'page', textContent: 'Lịch sử' }),
      ]),
    );

    var headerRow = el('div', {
      style:
        'display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px;',
    });
    headerRow.appendChild(
      el('div', {}, [
        el('h1', { style: 'margin-bottom: 4px;', textContent: 'Lịch sử làm bài' }),
        el('p', {
          style: 'color: var(--text-muted); margin: 0;',
          textContent:
            'Cơ chế lưu hiện tại: ' +
            Storage.getStorageMode() +
            ' • Tổng cộng ' +
            appState.attempts.length +
            ' lượt thi.',
        }),
      ]),
    );

    var statusBanner = el('div', {
      className: 'notice notice-info',
      role: 'status',
      hidden: true,
      style: 'margin-bottom: 14px;',
    });

    var importFileInput = el('input', {
      type: 'file',
      accept: '.json,application/json',
      className: 'visually-hidden',
      onChange: function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          Storage.importAttemptsJson(String(reader.result || ''))
            .then(function (res) {
              return reconcileAttempts().then(function () {
                statusBanner.className = 'notice notice-info';
                statusBanner.textContent =
                  'Đã khôi phục ' + res.importedCount + ' lượt thi từ file sao lưu.';
                statusBanner.hidden = false;
                renderHistory();
              });
            })
            .catch(function (err) {
              statusBanner.className = 'notice notice-error';
              statusBanner.textContent = (err && err.message) || 'Không thể nhập file lịch sử.';
              statusBanner.hidden = false;
            });
        };
        reader.readAsText(file, 'utf-8');
        e.target.value = '';
      },
    });

    var importBankInput = el('input', {
      type: 'file',
      accept: '.json,application/json',
      className: 'visually-hidden',
      onChange: function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var parsed = JSON.parse(String(reader.result || ''));
            var rawQs = Array.isArray(parsed) ? parsed : parsed.questions;
            if (!Array.isArray(rawQs) || rawQs.length === 0) {
              throw new Error('File JSON không chứa mảng câu hỏi hợp lệ.');
            }
            var newBank = BankLoader.parseAndValidateBank(
              rawQs,
              appState.bank.blueprints,
              appState.bank.tagsCatalog,
              appState.bank.extractionReport,
            );
            appState.bank = newBank;
            statusBanner.className = 'notice notice-info';
            statusBanner.textContent =
              'Đã nạp tạm thời ngân hàng tùy chỉnh (' +
              newBank.questions.length +
              ' câu). Tải lại trang sẽ quay về bộ dữ liệu mặc định.';
            statusBanner.hidden = false;
          } catch (err) {
            statusBanner.className = 'notice notice-error';
            statusBanner.textContent = (err && err.message) || 'File ngân hàng JSON không hợp lệ.';
            statusBanner.hidden = false;
          }
        };
        reader.readAsText(file, 'utf-8');
        e.target.value = '';
      },
    });

    var actionsGroup = el('div', { style: 'display: flex; flex-wrap: wrap; gap: 8px;' }, [
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        textContent: 'Xuất lịch sử JSON',
        onClick: function () {
          Storage.exportAttemptsJson().then(function (jsonStr) {
            var blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'ml-lab-history-backup.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          });
        },
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        textContent: 'Nhập lịch sử JSON',
        onClick: function () {
          importFileInput.click();
        },
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        textContent: 'Nạp ngân hàng JSON',
        onClick: function () {
          importBankInput.click();
        },
      }),
    ]);

    if (appState.attempts.length > 0) {
      actionsGroup.appendChild(
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          textContent: 'Xóa lịch sử',
          onClick: function () {
            Renderer.openModalDialog({
              title: 'Xóa toàn bộ lịch sử làm bài?',
              body:
                'Thao tác này sẽ xóa vĩnh viễn tất cả các lượt thi đã lưu trên trình duyệt hiện tại và không thể khôi phục.',
              actions: [
                { label: 'Hủy', className: 'btn btn-secondary', autofocus: true },
                {
                  label: 'Xác nhận xóa',
                  className: 'btn btn-danger',
                  onClick: function (close) {
                    Storage.clearAllAttempts()
                      .then(reconcileAttempts)
                      .then(function () {
                        close();
                        renderHistory();
                      });
                  },
                },
              ],
            });
          },
        }),
      );
    }

    headerRow.appendChild(actionsGroup);
    container.appendChild(headerRow);
    container.appendChild(statusBanner);
    container.appendChild(importFileInput);
    container.appendChild(importBankInput);

    if (appState.attempts.length === 0) {
      container.appendChild(
        el('div', { className: 'flat-panel' }, [
          el('p', { textContent: 'Bạn chưa có lượt làm bài nào.' }),
          el('a', { href: '#/exams', className: 'btn btn-primary', textContent: 'Đi tới Kho đề' }),
        ]),
      );
    } else {
      var tWrap = el('div', {
        tabindex: '0',
        role: 'region',
        'aria-label': 'Bảng lịch sử làm bài',
        className: 'table-wrapper',
      });
      var tbl = el('table', { className: 'data-table' }, [
        el('thead', {}, [
          el('tr', {}, [
            el('th', { scope: 'col', textContent: 'Đề thi' }),
            el('th', { scope: 'col', textContent: 'Chế độ' }),
            el('th', { scope: 'col', textContent: 'Hình thức' }),
            el('th', { scope: 'col', textContent: 'Bắt đầu' }),
            el('th', { scope: 'col', textContent: 'Trạng thái' }),
            el('th', { scope: 'col', textContent: 'Tiến độ / Điểm' }),
            el('th', { scope: 'col', textContent: 'Thao tác' }),
          ]),
        ]),
      ]);
      var tb = el('tbody');
      appState.attempts.forEach(function (att) {
        var isActive = att.status === 'active';
        var startStr = new Date(att.startedAt).toLocaleString('vi-VN');
        var statusTag =
          att.status === 'active'
            ? el('span', { className: 'status-tag status-draft', textContent: 'Đang làm' })
            : att.status === 'finished'
              ? el('span', { className: 'status-tag status-correct', textContent: 'Hoàn thành' })
              : el('span', { className: 'status-tag', textContent: 'Hết giờ' });

        var progressStr = isActive
          ? att.questions.length + ' câu'
          : att.result && att.result.scoreOn10 !== null
            ? att.result.scoreOn10 +
              '/10 (' +
              att.result.gradableCount +
              '/' +
              att.questions.length +
              ' có khóa)'
            : 'Đã nộp ' +
              (att.result ? att.result.submittedCount : 0) +
              '/' +
              att.questions.length +
              ' câu (chưa có khóa)';

        var titleCell = el('td', {}, [el('strong', { textContent: att.title })]);
        if (att.seed) {
          titleCell.appendChild(
            el('div', {
              style: 'font-size: 0.8rem; color: var(--text-muted);',
              textContent: 'Seed: ' + att.seed,
            }),
          );
        }

        tb.appendChild(
          el('tr', {}, [
            titleCell,
            el('td', { textContent: att.mode === 'mock' ? 'Mô phỏng HUST' : 'Đề gốc' }),
            el('td', { textContent: att.studyMode === 'practice' ? 'Luyện tập' : 'Thi thử' }),
            el('td', { textContent: startStr }),
            el('td', {}, [statusTag]),
            el('td', { textContent: progressStr }),
            el('td', {}, [
              el('a', {
                href: isActive ? '#/attempt/' + att.id : '#/result/' + att.id,
                className: 'btn btn-secondary btn-sm',
                textContent: isActive ? 'Tiếp tục' : 'Xem kết quả',
              }),
            ]),
          ]),
        );
      });
      tbl.appendChild(tb);
      tWrap.appendChild(tbl);
      container.appendChild(tWrap);
    }

    renderAppShell('Lịch sử làm bài', 'history', container);
  }

  /* ==================== HASH ROUTER ==================== */
  function renderRoute() {
    runCleanups();

    if (!appState.bank && !appState.bankError) {
      return;
    }

    var rawHash = window.location.hash || '#/exams';
    var cleanPath = rawHash.replace(/^#/, '');
    if (!cleanPath || cleanPath === '/') {
      window.location.hash = '#/exams';
      return;
    }

    var parts = cleanPath.split('/').filter(Boolean);
    if (parts[0] === 'exams' && parts.length === 1) {
      renderDashboard();
    } else if (parts[0] === 'exams' && parts.length === 2) {
      renderExamDetail(decodeURIComponent(parts[1]), false);
    } else if (parts[0] === 'mock' && parts[1] === 'new') {
      renderMockBuilder();
    } else if (parts[0] === 'mock' && parts[1] === 'detail') {
      renderExamDetail(null, true);
    } else if (parts[0] === 'start' && parts.length === 2) {
      renderPreflight(decodeURIComponent(parts[1]));
    } else if (parts[0] === 'attempt' && parts.length === 2) {
      renderExamRunner(decodeURIComponent(parts[1]));
    } else if (parts[0] === 'result' && parts.length === 2) {
      renderResult(decodeURIComponent(parts[1]));
    } else if (parts[0] === 'history') {
      renderHistory();
    } else {
      window.location.hash = '#/exams';
    }
  }

  function bootstrap() {
    try {
      appState.bank = MLLab.BankLoader.loadDefaultBank();
    } catch (err) {
      appState.bankError = (err && err.message) || 'Không thể nạp ngân hàng câu hỏi.';
    }

    MLLab.Storage.initStorage()
      .then(reconcileAttempts)
      .catch(function () {
        appState.attempts = [];
      })
      .finally(function () {
        window.addEventListener('hashchange', renderRoute);
        renderRoute();
      });
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
