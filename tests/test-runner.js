(function (root) {
  'use strict';

  var MLLab = root.MLLab;

  function assert(cond, msg) {
    if (!cond) {
      throw new Error('Assertion failed: ' + msg);
    }
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error(msg + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
    }
  }

  function runAllTests() {
    var results = [];
    function test(name, fn) {
      try {
        fn();
        results.push({ name: name, passed: true });
      } catch (err) {
        results.push({ name: name, passed: false, error: err && err.message ? err.message : String(err) });
      }
    }

    var BankLoader = MLLab.BankLoader;
    var Generator = MLLab.Generator;
    var Engine = MLLab.Engine;
    var Grading = MLLab.Grading;
    var Renderer = MLLab.Renderer;

    var realBank = BankLoader.loadDefaultBank();

    test('1. Nạp đủ 236 câu hỏi từ 6 kỳ thi thật, không trùng ID', function () {
      assertEqual(realBank.questions.length, 236, 'Tổng số câu hỏi');
      assertEqual(realBank.sources.length, 6, 'Số kỳ thi');
      assertEqual(realBank.sources[0].source, '20261_gk', 'Kỳ mới nhất đầu tiên');
      assertEqual(realBank.sources[0].examType, 'midterm', '20261_gk là giữa kỳ');
    });

    test('2. Đề gốc 20242 giữ đúng 39 câu theo thứ tự stt tăng dần', function () {
      var qs20242 = Generator.selectOriginalExam(realBank, '20242');
      assertEqual(qs20242.length, 39, 'Số câu 20242');
      for (var i = 1; i < qs20242.length; i += 1) {
        assert(qs20242[i].stt >= qs20242[i - 1].stt, 'stt tăng dần');
      }
    });

    test('3. Đề gốc 20261_gk giữ 40 câu (gồm 5 câu short_answer), không vào mock final mặc định', function () {
      var qs20261 = Generator.selectOriginalExam(realBank, '20261_gk');
      assertEqual(qs20261.length, 40, 'Số câu 20261_gk');
      var sa = qs20261.filter(function (q) {
        return q.type === 'short_answer';
      });
      assertEqual(sa.length, 5, '5 câu short_answer');
    });

    test('4. Largest Remainder phân bổ đúng tổng 40 câu', function () {
      var quotas = Generator.largestRemainderAllocation(
        {
          fundamentals_assessment: 10 / 39,
          linear_regression: 5 / 39,
          clustering: 5 / 39,
          trees_ensemble: 5 / 39,
          preprocessing: 5 / 39,
          svm: 3 / 39,
          knn: 3 / 39,
          probability: 3 / 39,
          neural_network: 0,
          association_rules: 0,
          other: 0,
        },
        40,
      );
      var sum = Object.values(quotas).reduce(function (a, b) {
        return a + b;
      }, 0);
      assertEqual(sum, 40, 'Tổng quota');
      assertEqual(quotas.fundamentals_assessment, 11, 'Quota fundamentals_assessment');
    });

    test('5. Mock Final 40 câu: tái tạo theo seed, không trùng ID/nội dung, không lẫn midterm/needs_review', function () {
      var cfg = {
        examType: 'final',
        questionCount: 40,
        blueprintMode: 'latest_reliable',
        poolScope: 'same_exam_type',
        onlyGradable: false,
        seed: 'OFFLINE-SEED-1',
        durationSeconds: 3600,
        submissionPolicy: 'manual_per_question',
      };
      var r1 = Generator.generateMockExam(cfg, realBank);
      var r2 = Generator.generateMockExam(cfg, realBank);
      assertEqual(r1.actualCount, 40, 'Đủ 40 câu');
      assertEqual(
        JSON.stringify(
          r1.questions.map(function (q) {
            return q.id;
          }),
        ),
        JSON.stringify(
          r2.questions.map(function (q) {
            return q.id;
          }),
        ),
        'Cùng seed tạo cùng thứ tự câu',
      );
      var idSet = new Set(
        r1.questions.map(function (q) {
          return q.id;
        }),
      );
      var dupSet = new Set(
        r1.questions.map(function (q) {
          return Generator.buildDuplicateKey(q);
        }),
      );
      assertEqual(idSet.size, 40, 'Không trùng ID');
      assertEqual(dupSet.size, 40, 'Không trùng nội dung');
      assert(
        r1.questions.every(function (q) {
          return q.source !== '20261_gk' && !q.needs_review && q.type !== 'unknown';
        }),
        'Không lẫn midterm/needs_review/unknown',
      );
    });

    test('6. Đa dạng hóa KNN: 5 tag lấy 5 tag, 3 tag vẫn lấy đủ 5 câu', function () {
      function mkKnn(id, tag) {
        return {
          id: id,
          stt: 1,
          source: '20242',
          topic: 'knn',
          tag: tag,
          type: 'single_choice',
          question: 'KNN ' + id + ' ' + tag,
          options: [
            { id: 'A', text: 'A' },
            { id: 'B', text: 'B' },
          ],
          correct_answers: [],
          explanation: '',
          has_image: false,
          images: [],
          source_pages: [1],
          needs_review: false,
          review_note: '',
        };
      }
      var b5 = BankLoader.parseAndValidateBank([
        mkKnn('1', 'knn_basics'),
        mkKnn('2', 'knn_basics'),
        mkKnn('3', 'knn_parameter_k'),
        mkKnn('4', 'knn_complexity'),
        mkKnn('5', 'knn_prediction'),
        mkKnn('6', 'knn_distance'),
      ]);
      var res5 = Generator.generateMockExam(
        {
          examType: 'final',
          questionCount: 5,
          blueprintMode: 'latest_reliable',
          poolScope: 'same_exam_type',
          seed: 'K5',
          durationSeconds: 600,
        },
        b5,
      );
      assertEqual(Object.keys(res5.actualTagDistribution).length, 5, 'Đủ 5 tag');

      var b3 = BankLoader.parseAndValidateBank([
        mkKnn('1', 'knn_basics'),
        mkKnn('2', 'knn_basics'),
        mkKnn('3', 'knn_parameter_k'),
        mkKnn('4', 'knn_parameter_k'),
        mkKnn('5', 'knn_distance'),
      ]);
      var res3 = Generator.generateMockExam(
        {
          examType: 'final',
          questionCount: 5,
          blueprintMode: 'latest_reliable',
          poolScope: 'same_exam_type',
          seed: 'K3',
          durationSeconds: 600,
        },
        b3,
      );
      assertEqual(res3.actualCount, 5, '3 tag vẫn đủ 5 câu');
    });

    test('7. Exam Engine: Draft vs Committed, Dirty state và Idempotent Finish', function () {
      var q1 = {
        id: 'Q1',
        index: 0,
        stt: 1,
        source: '20242',
        topic: 'knn',
        stratum: 'knn',
        tag: 'knn_basics',
        type: 'single_choice',
        question: 'Test?',
        options: [
          { id: 'A', text: 'A' },
          { id: 'B', text: 'B' },
        ],
        correct_answers: ['A'],
        explanation: '',
        has_image: false,
        images: [],
        source_pages: [1],
        needs_review: false,
        review_note: '',
      };
      var att = Engine.createAttempt({
        title: 'Test',
        mode: 'original',
        examType: 'final',
        source: '20242',
        bankVersion: 'v1',
        durationSeconds: 600,
        submissionPolicy: 'manual_per_question',
        questions: [q1],
        now: 1000,
      });
      att = Engine.updateDraft(att, 'Q1', 'A', 2000);
      assertEqual(Engine.getQuestionAnswerState(att.answers.Q1), 'draft', 'Draft state');
      att = Engine.commitAnswer(att, 'Q1', 3000);
      assertEqual(Engine.getQuestionAnswerState(att.answers.Q1), 'submitted', 'Submitted state');
      att = Engine.updateDraft(att, 'Q1', 'B', 4000);
      assertEqual(
        Engine.getQuestionAnswerState(att.answers.Q1),
        'dirty_after_submit',
        'Dirty state',
      );
      var fin1 = Engine.finishAttempt(att, 'user_submit', 5000);
      assertEqual(fin1.result.scoreOn10, 10, 'Chấm theo bản committed A');
      var fin2 = Engine.finishAttempt(fin1, 'user_submit', 6000);
      assertEqual(fin2, fin1, 'Idempotent finish');
    });

    test('8. Grading: Không hiện 0/10 khi thiếu khóa, chấm đúng multiple >4 lựa chọn và partial coverage', function () {
      var noKey = {
        id: 'NK',
        index: 0,
        stt: 1,
        source: '20242',
        topic: 'knn',
        stratum: 'knn',
        tag: 'knn_basics',
        type: 'single_choice',
        question: 'Q?',
        options: [{ id: 'A', text: 'A' }],
        correct_answers: [],
        explanation: '',
        has_image: false,
        images: [],
        source_pages: [1],
        needs_review: false,
        review_note: '',
      };
      var att0 = Engine.createAttempt({
        title: 'NoKey',
        mode: 'original',
        examType: 'final',
        bankVersion: 'v1',
        durationSeconds: 600,
        submissionPolicy: 'manual_per_question',
        questions: [noKey],
        now: 1000,
      });
      var fin0 = Engine.finishAttempt(att0, 'user_submit', 2000);
      assertEqual(fin0.result.scoringStatus, 'ungraded_no_keys', 'ungraded_no_keys');
      assertEqual(fin0.result.scoreOn10, null, 'scoreOn10 is null');

      var mc6 = {
        id: 'MC6',
        index: 0,
        stt: 1,
        source: '20242',
        topic: 'svm',
        stratum: 'svm',
        tag: 'svm_basics',
        type: 'multiple_choice',
        question: 'MC6?',
        options: ['A', 'B', 'C', 'D', 'E', 'F'].map(function (x) {
          return { id: x, text: x };
        }),
        correct_answers: ['B', 'E', 'F'],
        explanation: '',
        has_image: false,
        images: [],
        source_pages: [1],
        needs_review: false,
        review_note: '',
      };
      assertEqual(Grading.gradeQuestion(mc6, ['F', 'B', 'E']).status, 'correct', 'Exact set match');
      assertEqual(Grading.gradeQuestion(mc6, ['B', 'E']).status, 'incorrect', 'Missing option');
    });

    if (typeof document !== 'undefined' && Renderer) {
      test('9. Renderer: Chặn XSS script/javascript: và render bảng + KaTeX an toàn', function () {
        var dom = Renderer.renderMathMarkdown(
          'Test <script>window.__xss=1</script> [bad](javascript:alert(1)) $x^2$\n\n| A | B |\n|---|---|\n| 1 | 2 |',
        );
        assertEqual(dom.querySelector('script'), null, 'Không có thẻ script');
        assertEqual(dom.querySelector('a[href^="javascript:"]'), null, 'Không có link javascript:');
        assert(dom.querySelector('.table-wrapper table') !== null, 'Có bảng trong wrapper');
        assert(dom.querySelector('.katex') !== null, 'Có KaTeX offline');
      });
    }

    test('10. Ngân hàng câu hỏi đã giải: 229/236 câu có đáp án & lời giải, 4 câu short_answer chấm đúng', function () {
      var solved = realBank.questions.filter(function (q) {
        return q.correct_answers && q.correct_answers.length > 0 && q.explanation;
      });
      assertEqual(solved.length, 229, 'Số câu đã giải');
      var gk = Generator.selectOriginalExam(realBank, '20261_gk');
      var q001 = gk.find(function (q) { return q.id === 'ML_20261_GK_001'; });
      var q009 = gk.find(function (q) { return q.id === 'ML_20261_GK_009'; });
      var q024 = gk.find(function (q) { return q.id === 'ML_20261_GK_024'; });
      var q034 = gk.find(function (q) { return q.id === 'ML_20261_GK_034'; });
      assertEqual(Grading.gradeQuestion(q001, '0.074').status, 'correct', 'GK_001 = 0.074');
      assertEqual(Grading.gradeQuestion(q009, ' +1 ').status, 'correct', 'GK_009 = +1');
      assertEqual(Grading.gradeQuestion(q024, '7.110').status, 'correct', 'GK_024 = 7.110');
      assertEqual(Grading.gradeQuestion(q034, '4.743').status, 'correct', 'GK_034 = 4.743');
    });

    test('11. Practice Mode: kiểm tra ngay, bảo toàn kết quả lần đầu khi làm lại, và hỗ trợ không đồng hồ', function () {
      var qs20242 = Generator.selectOriginalExam(realBank, '20242');
      var q1 = qs20242[0];
      var q2 = qs20242[1];
      var wrongOpt = q2.options.find(function (o) { return q2.correct_answers.indexOf(o.id) === -1; });
      var patt = Engine.createAttempt({
        title: 'Practice 20242',
        mode: 'original',
        studyMode: 'practice',
        hasTimer: false,
        examType: 'final',
        source: '20242',
        bankVersion: realBank.bankVersion,
        durationSeconds: 0,
        questions: [q1, q2],
        now: 1000,
      });
      assertEqual(patt.deadlineAt, null, 'Không có deadline khi tắt đồng hồ');
      patt = Engine.updateDraft(patt, q2.id, wrongOpt.id, 2000);
      patt = Engine.checkPracticeAnswer(patt, q2.id, 3000);
      assertEqual(patt.answers[q2.id].firstCheckStatus, 'incorrect', 'Lần đầu sai');
      patt = Engine.retryPracticeQuestion(patt, q2.id, 4000);
      patt = Engine.updateDraft(patt, q2.id, q2.correct_answers[0], 5000);
      patt = Engine.checkPracticeAnswer(patt, q2.id, 6000);
      assertEqual(patt.answers[q2.id].firstCheckStatus, 'incorrect', 'Vẫn giữ kết quả lần đầu sai');
      assertEqual(patt.answers[q2.id].latestCheckStatus, 'correct', 'Lần làm lại đúng');
      var fin = Engine.finishAttempt(patt, 'user_submit', 11000);
      assertEqual(fin.result.durationUsedSeconds, 10, 'Thời gian luyện tập thực tế 10s');
      assertEqual(fin.result.practiceStats.firstIncorrectCount, 1, 'Thống kê lần đầu sai 1');
      assertEqual(fin.result.correctCount, 1, 'Thống kê cuối cùng đúng 1');
    });

    return results;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      var results = runAllTests();
      var summary = document.getElementById('test-summary');
      var list = document.getElementById('test-list');
      var passed = results.filter(function (r) {
        return r.passed;
      }).length;
      if (summary) {
        summary.textContent = 'Kết quả: ' + passed + '/' + results.length + ' test đạt.';
        summary.className = passed === results.length ? 'notice notice-info' : 'notice notice-error';
      }
      if (list) {
        results.forEach(function (r) {
          var li = document.createElement('li');
          li.style.marginBottom = '8px';
          li.textContent = (r.passed ? '✓ PASS: ' : '✗ FAIL: ') + r.name + (r.error ? ' — ' + r.error : '');
          list.appendChild(li);
        });
      }
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { runAllTests: runAllTests };
  }
})(typeof window !== 'undefined' ? window : globalThis);
