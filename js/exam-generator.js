(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  function xmur3(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i += 1) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function nextSeed() {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^ (h >>> 16)) >>> 0;
    };
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function nextFloat() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createSeededRandom(seed) {
    var seedFn = xmur3(seed || 'ml-lab-default-seed');
    return mulberry32(seedFn());
  }

  function generateRandomSeed() {
    var now = Date.now().toString(36).toUpperCase();
    var rand = Math.floor(Math.random() * 0xfffff)
      .toString(36)
      .toUpperCase()
      .padStart(4, '0');
    return 'HUST-' + now + '-' + rand;
  }

  function seededShuffle(items, rng) {
    var result = items.slice();
    for (var i = result.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }

  function normalizeSegment(text) {
    return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function buildDuplicateKey(question) {
    var qNorm = normalizeSegment(question.question);
    var optsNorm = (question.options || [])
      .map(function (opt) {
        return normalizeSegment(opt.text);
      })
      .sort();
    return qNorm + '||' + optsNorm.join('|');
  }

  function emptyStratumWeights() {
    return {
      fundamentals_assessment: 0,
      linear_regression: 0,
      clustering: 0,
      trees_ensemble: 0,
      preprocessing: 0,
      svm: 0,
      knn: 0,
      probability: 0,
      neural_network: 0,
      association_rules: 0,
      other: 0,
    };
  }

  function compareSourcesNewestFirst(a, b) {
    var numA = parseInt(String(a).replace(/\D/g, ''), 10) || 0;
    var numB = parseInt(String(b).replace(/\D/g, ''), 10) || 0;
    if (numA !== numB) return numB - numA;
    return String(b).localeCompare(String(a));
  }

  function computeReferenceDistribution(blueprints, config) {
    var Constants = MLLab.Constants;
    var matching = blueprints
      .filter(function (bp) {
        return bp.exam_type === config.examType && bp.total_questions > 0;
      })
      .sort(function (a, b) {
        return compareSourcesNewestFirst(a.source, b.source);
      });

    var selectedBlueprints = [];
    if (config.blueprintMode === 'specific_source' && config.referenceSource) {
      var exact = blueprints.find(function (bp) {
        return bp.source === config.referenceSource;
      });
      if (exact && exact.total_questions > 0) {
        selectedBlueprints = [exact];
      }
    } else if (config.blueprintMode === 'average_same_type') {
      selectedBlueprints = matching;
    } else if (matching.length > 0) {
      selectedBlueprints = [matching[0]];
    }

    if (selectedBlueprints.length === 0 && blueprints.length > 0) {
      selectedBlueprints = [blueprints[0]];
    }

    var stratumWeights = emptyStratumWeights();
    var topicWeightsWithinStratum = {};
    for (var i = 0; i < Constants.STRATUM_ORDER.length; i += 1) {
      topicWeightsWithinStratum[Constants.STRATUM_ORDER[i]] = {};
    }
    var preferredTags = new Set();

    if (selectedBlueprints.length === 0) {
      return {
        referenceSources: [],
        stratumWeights: stratumWeights,
        topicWeightsWithinStratum: topicWeightsWithinStratum,
        preferredTags: preferredTags,
      };
    }

    var n = selectedBlueprints.length;
    for (var b = 0; b < selectedBlueprints.length; b += 1) {
      var bp = selectedBlueprints[b];
      var topicValues = Object.values(bp.topic_distribution || {});
      var total =
        topicValues.reduce(function (acc, v) {
          return acc + v;
        }, 0) || bp.total_questions;
      if (total <= 0) continue;

      var topicEntries = Object.entries(bp.topic_distribution || {});
      for (var t = 0; t < topicEntries.length; t += 1) {
        var topic = topicEntries[t][0];
        var count = topicEntries[t][1];
        if (count <= 0) continue;
        var stratum = Constants.getStratumForTopic(topic);
        var proportion = count / total;
        stratumWeights[stratum] += proportion / n;
        topicWeightsWithinStratum[stratum][topic] =
          (topicWeightsWithinStratum[stratum][topic] || 0) + proportion / n;
      }

      var tagEntries = Object.entries(bp.tag_distribution || {});
      for (var tg = 0; tg < tagEntries.length; tg += 1) {
        if (tagEntries[tg][1] > 0) {
          preferredTags.add(tagEntries[tg][0]);
        }
      }
    }

    for (var sIdx = 0; sIdx < Constants.STRATUM_ORDER.length; sIdx += 1) {
      var st = Constants.STRATUM_ORDER[sIdx];
      var topicObj = topicWeightsWithinStratum[st];
      var sum = Object.values(topicObj).reduce(function (acc, v) {
        return acc + v;
      }, 0);
      if (sum > 0) {
        var keys = Object.keys(topicObj);
        for (var k = 0; k < keys.length; k += 1) {
          topicObj[keys[k]] /= sum;
        }
      }
    }

    return {
      referenceSources: selectedBlueprints.map(function (bp2) {
        return bp2.source;
      }),
      stratumWeights: stratumWeights,
      topicWeightsWithinStratum: topicWeightsWithinStratum,
      preferredTags: preferredTags,
    };
  }

  function largestRemainderAllocation(weights, totalCount, tieBreakOrder) {
    var Constants = MLLab.Constants;
    var order = tieBreakOrder || Constants.STRATUM_ORDER;
    var quotas = emptyStratumWeights();
    if (totalCount <= 0) return quotas;

    var weightSum = Constants.STRATUM_ORDER.reduce(function (acc, s) {
      return acc + Math.max(0, weights[s] || 0);
    }, 0);

    if (weightSum <= 0) {
      quotas.fundamentals_assessment = totalCount;
      return quotas;
    }

    var items = Constants.STRATUM_ORDER.map(function (stratum, idx) {
      var normalizedWeight = Math.max(0, weights[stratum] || 0) / weightSum;
      var raw = normalizedWeight * totalCount;
      var base = Math.floor(raw);
      var remainder = raw - base;
      var tieIndex = order.indexOf(stratum);
      return {
        stratum: stratum,
        base: base,
        remainder: remainder,
        tieOrder: tieIndex >= 0 ? tieIndex : idx,
      };
    });

    var allocated = 0;
    for (var i = 0; i < items.length; i += 1) {
      quotas[items[i].stratum] = items[i].base;
      allocated += items[i].base;
    }

    var remaining = totalCount - allocated;
    if (remaining > 0) {
      var sorted = items.slice().sort(function (a, b) {
        if (Math.abs(b.remainder - a.remainder) > 1e-12) {
          return b.remainder - a.remainder;
        }
        return a.tieOrder - b.tieOrder;
      });
      for (var r = 0; r < remaining; r += 1) {
        var target = sorted[r % sorted.length];
        quotas[target.stratum] += 1;
      }
    }

    return quotas;
  }

  function toSnapshot(q, index, customOptions) {
    var Constants = MLLab.Constants;
    var Grading = MLLab.Grading;
    var opts = customOptions || q.options || [];
    return {
      id: q.id,
      index: index,
      stt: q.stt,
      source: q.source,
      topic: q.topic,
      stratum: Constants.getStratumForTopic(q.topic),
      tag: q.tag || 'other',
      type: Grading.normalizeQuestionType(q.type),
      question: q.question,
      options: opts.map(function (opt) {
        return { id: opt.id, text: opt.text };
      }),
      correct_answers: (q.correct_answers || []).slice(),
      explanation: q.explanation || '',
      answer_source:
        q.answer_source ||
        (q.correct_answers && q.correct_answers.length > 0 ? 'verified' : 'unanswered'),
      has_image: Boolean(q.has_image),
      images: (q.images || []).slice(),
      source_pages: (q.source_pages || []).slice(),
      needs_review: Boolean(q.needs_review),
      review_note: q.review_note || '',
      points: q.points,
      short_answer_rules: q.short_answer_rules,
    };
  }

  function selectOriginalExam(bank, source) {
    var filtered = bank.questions.filter(function (q) {
      return q.source === source;
    });

    var indexed = filtered.map(function (q, originalIdx) {
      return { q: q, originalIdx: originalIdx };
    });

    indexed.sort(function (a, b) {
      var sttA = a.q.stt;
      var sttB = b.q.stt;
      if (sttA !== null && sttA !== undefined && sttB !== null && sttB !== undefined) {
        if (sttA !== sttB) return sttA - sttB;
        return a.originalIdx - b.originalIdx;
      }
      if (sttA !== null && sttA !== undefined && (sttB === null || sttB === undefined)) return -1;
      if ((sttA === null || sttA === undefined) && sttB !== null && sttB !== undefined) return 1;
      return a.originalIdx - b.originalIdx;
    });

    return indexed.map(function (item, idx) {
      return toSnapshot(item.q, idx);
    });
  }

  function isOptionOrderSensitive(q) {
    var combined = (
      q.question +
      ' ' +
      (q.options || [])
        .map(function (o) {
          return o.text;
        })
        .join(' ')
    ).toLowerCase();
    return /\b(tất cả|cả a và b|cả hai|all of the above|none of the above|trên đều đúng|trên đều sai)\b/i.test(
      combined,
    );
  }

  function isEligibleForMock(q, onlyGradable) {
    var Grading = MLLab.Grading;
    if (q.needs_review) return false;
    var qType = Grading.normalizeQuestionType(q.type);
    if (qType === 'unknown') return false;
    if (!q.question || !q.question.trim()) return false;
    if (
      (qType === 'single_choice' || qType === 'multiple_choice' || qType === 'true_false') &&
      (!q.options || q.options.length === 0)
    ) {
      return false;
    }
    if (onlyGradable && !Grading.isQuestionGradable(q)) {
      return false;
    }
    return true;
  }

  function getEffectiveTag(q, bank) {
    if (q.tag && bank.tagToTopic[q.tag] === q.topic) return q.tag;
    if (q.tag && q.tag.trim().length > 0) return q.tag;
    return 'other';
  }

  function sampleFromPoolWithTagDiversity(
    pool,
    quota,
    preferredTags,
    bank,
    usedIds,
    usedDuplicateKeys,
    rng,
  ) {
    if (quota <= 0 || pool.length === 0) return [];

    var available = pool.filter(function (q) {
      return !usedIds.has(q.id) && !usedDuplicateKeys.has(buildDuplicateKey(q));
    });
    if (available.length === 0) return [];

    var byTag = new Map();
    for (var i = 0; i < available.length; i += 1) {
      var q = available[i];
      var tag = getEffectiveTag(q, bank);
      if (!byTag.has(tag)) byTag.set(tag, []);
      byTag.get(tag).push(q);
    }

    byTag.forEach(function (list, tagKey) {
      byTag.set(tagKey, seededShuffle(list, rng));
    });

    var tagUsageCount = new Map();
    var picked = [];
    var allTags = Array.from(byTag.keys());
    var preferredList = seededShuffle(
      allTags.filter(function (t) {
        return preferredTags.has(t);
      }),
      rng,
    );
    var otherList = seededShuffle(
      allTags.filter(function (t) {
        return !preferredTags.has(t);
      }),
      rng,
    );
    var initialTagOrder = preferredList.concat(otherList);

    for (var tIdx = 0; tIdx < initialTagOrder.length; tIdx += 1) {
      if (picked.length >= quota) break;
      var tagName = initialTagOrder[tIdx];
      var bucket = byTag.get(tagName);
      while (bucket.length > 0) {
        var candidate = bucket.pop();
        var dupKey = buildDuplicateKey(candidate);
        if (!usedIds.has(candidate.id) && !usedDuplicateKeys.has(dupKey)) {
          usedIds.add(candidate.id);
          usedDuplicateKeys.add(dupKey);
          picked.push(candidate);
          tagUsageCount.set(tagName, (tagUsageCount.get(tagName) || 0) + 1);
          break;
        }
      }
    }

    while (picked.length < quota) {
      var nonEmptyTags = allTags.filter(function (t) {
        return byTag.get(t).some(function (q2) {
          return !usedIds.has(q2.id) && !usedDuplicateKeys.has(buildDuplicateKey(q2));
        });
      });
      if (nonEmptyTags.length === 0) break;

      var shuffledTags = seededShuffle(nonEmptyTags, rng).sort(function (a, b) {
        return (tagUsageCount.get(a) || 0) - (tagUsageCount.get(b) || 0);
      });

      var pickedInPass = false;
      for (var sIdx = 0; sIdx < shuffledTags.length; sIdx += 1) {
        if (picked.length >= quota) break;
        var tKey = shuffledTags[sIdx];
        var tBucket = byTag.get(tKey);
        while (tBucket.length > 0) {
          var cand = tBucket.pop();
          var dKey = buildDuplicateKey(cand);
          if (!usedIds.has(cand.id) && !usedDuplicateKeys.has(dKey)) {
            usedIds.add(cand.id);
            usedDuplicateKeys.add(dKey);
            picked.push(cand);
            tagUsageCount.set(tKey, (tagUsageCount.get(tKey) || 0) + 1);
            pickedInPass = true;
            break;
          }
        }
      }
      if (!pickedInPass) break;
    }

    return picked;
  }

  function sampleStratum(
    stratumPool,
    quota,
    topicWeights,
    preferredTags,
    bank,
    usedIds,
    usedDuplicateKeys,
    rng,
  ) {
    if (quota <= 0 || stratumPool.length === 0) return [];

    var topicsInPool = Array.from(
      new Set(
        stratumPool.map(function (q) {
          return q.topic;
        }),
      ),
    ).sort();

    if (topicsInPool.length <= 1 || Object.keys(topicWeights).length === 0) {
      return sampleFromPoolWithTagDiversity(
        stratumPool,
        quota,
        preferredTags,
        bank,
        usedIds,
        usedDuplicateKeys,
        rng,
      );
    }

    var rawAlloc = topicsInPool.map(function (topic) {
      var w = topicWeights[topic] || 0;
      var raw = w * quota;
      return { topic: topic, base: Math.floor(raw), rem: raw - Math.floor(raw) };
    });

    var topicQuota = {};
    var sumBase = 0;
    for (var i = 0; i < rawAlloc.length; i += 1) {
      topicQuota[rawAlloc[i].topic] = rawAlloc[i].base;
      sumBase += rawAlloc[i].base;
    }
    var remNeeded = quota - sumBase;
    var sortedRem = rawAlloc.slice().sort(function (a, b) {
      return b.rem - a.rem || a.topic.localeCompare(b.topic);
    });
    for (var r = 0; r < remNeeded; r += 1) {
      topicQuota[sortedRem[r % sortedRem.length].topic] += 1;
    }

    var picked = [];
    for (var t = 0; t < topicsInPool.length; t += 1) {
      var tp = topicsInPool[t];
      var qNeed = topicQuota[tp] || 0;
      if (qNeed <= 0) continue;
      var subPool = stratumPool.filter(function (q) {
        return q.topic === tp;
      });
      var subPicked = sampleFromPoolWithTagDiversity(
        subPool,
        qNeed,
        preferredTags,
        bank,
        usedIds,
        usedDuplicateKeys,
        rng,
      );
      picked = picked.concat(subPicked);
    }

    if (picked.length < quota) {
      var fallbackPicked = sampleFromPoolWithTagDiversity(
        stratumPool,
        quota - picked.length,
        preferredTags,
        bank,
        usedIds,
        usedDuplicateKeys,
        rng,
      );
      picked = picked.concat(fallbackPicked);
    }

    return picked;
  }

  function generateMockExam(config, bank) {
    var Constants = MLLab.Constants;
    var Grading = MLLab.Grading;
    var seed = (config.seed && config.seed.trim()) || generateRandomSeed();
    var rng = createSeededRandom(seed);
    var warnings = [];

    var canonicalQuestions = bank.questions.slice().sort(function (a, b) {
      return a.id.localeCompare(b.id);
    });

    var blueprintExamType = new Map();
    for (var b = 0; b < bank.blueprints.length; b += 1) {
      blueprintExamType.set(bank.blueprints[b].source, bank.blueprints[b].exam_type);
    }

    var scopedQuestions = canonicalQuestions.filter(function (q) {
      if (config.poolScope === 'all_sources') return true;
      if (config.poolScope === 'selected_sources') {
        return (config.selectedSources || []).indexOf(q.source) !== -1;
      }
      var qExamType =
        blueprintExamType.get(q.source) || Constants.inferExamTypeFromSource(q.source);
      return qExamType === config.examType;
    });

    var eligible = scopedQuestions.filter(function (q) {
      return isEligibleForMock(q, Boolean(config.onlyGradable));
    });

    var refDist = computeReferenceDistribution(bank.blueprints, {
      examType: config.examType,
      blueprintMode: config.blueprintMode,
      referenceSource: config.referenceSource,
    });

    var targetDistribution = largestRemainderAllocation(
      refDist.stratumWeights,
      config.questionCount,
    );

    var groups = new Map();
    for (var sIdx = 0; sIdx < Constants.STRATUM_ORDER.length; sIdx += 1) {
      groups.set(Constants.STRATUM_ORDER[sIdx], []);
    }
    for (var eIdx = 0; eIdx < eligible.length; eIdx += 1) {
      var eq = eligible[eIdx];
      groups.get(Constants.getStratumForTopic(eq.topic)).push(eq);
    }

    var usedIds = new Set();
    var usedDuplicateKeys = new Set();
    var selectedRaw = [];
    var stratumShortfalls = [];

    for (var stIdx = 0; stIdx < Constants.STRATUM_ORDER.length; stIdx += 1) {
      var stratum = Constants.STRATUM_ORDER[stIdx];
      var quota = targetDistribution[stratum] || 0;
      if (quota <= 0) continue;
      var pool = groups.get(stratum) || [];
      var picked = sampleStratum(
        pool,
        quota,
        refDist.topicWeightsWithinStratum[stratum] || {},
        refDist.preferredTags,
        bank,
        usedIds,
        usedDuplicateKeys,
        rng,
      );
      selectedRaw = selectedRaw.concat(picked);
      if (picked.length < quota) {
        stratumShortfalls.push({ stratum: stratum, requested: quota, actual: picked.length });
      }
    }

    for (var sfIdx = 0; sfIdx < stratumShortfalls.length; sfIdx += 1) {
      var sf = stratumShortfalls[sfIdx];
      warnings.push({
        code: 'stratum_shortfall',
        stratum: sf.stratum,
        requested: sf.requested,
        actual: sf.actual,
        message:
          'Nhóm "' +
          Constants.STRATUM_LABELS_VI[sf.stratum] +
          '" yêu cầu ' +
          sf.requested +
          ' câu nhưng chỉ có ' +
          sf.actual +
          ' câu hợp lệ không trùng lặp; phần thiếu được bù sang các nhóm còn dư.',
      });
    }

    if (selectedRaw.length < config.questionCount) {
      var remainingNeeded = config.questionCount - selectedRaw.length;
      var positiveWeightStrata = Constants.STRATUM_ORDER.filter(function (s) {
        return (refDist.stratumWeights[s] || 0) > 0;
      }).sort(function (a, b2) {
        return (refDist.stratumWeights[b2] || 0) - (refDist.stratumWeights[a] || 0);
      });
      var zeroWeightStrata = Constants.STRATUM_ORDER.filter(function (s) {
        return (refDist.stratumWeights[s] || 0) <= 0;
      });

      var fillFromStrata = function (candidateStrata) {
        while (remainingNeeded > 0) {
          var addedAny = false;
          for (var c = 0; c < candidateStrata.length; c += 1) {
            if (remainingNeeded <= 0) break;
            var sName = candidateStrata[c];
            var extra = sampleFromPoolWithTagDiversity(
              groups.get(sName) || [],
              1,
              refDist.preferredTags,
              bank,
              usedIds,
              usedDuplicateKeys,
              rng,
            );
            if (extra.length > 0) {
              selectedRaw = selectedRaw.concat(extra);
              remainingNeeded -= extra.length;
              addedAny = true;
            }
          }
          if (!addedAny) break;
        }
      };

      fillFromStrata(positiveWeightStrata);
      if (remainingNeeded > 0) {
        fillFromStrata(zeroWeightStrata);
      }
    }

    if (selectedRaw.length < config.questionCount) {
      if (config.onlyGradable && selectedRaw.length === 0) {
        warnings.push({
          code: 'no_gradable_questions',
          requested: config.questionCount,
          actual: 0,
          message:
            'Ngân hàng hiện tại chưa có câu hỏi nào có đáp án chuẩn (correct_answers). Vui lòng tắt bộ lọc "Chỉ lấy câu có đáp án" để luyện tập.',
        });
      } else {
        warnings.push({
          code: 'bank_shortfall',
          requested: config.questionCount,
          actual: selectedRaw.length,
          message:
            'Chỉ sinh được ' +
            selectedRaw.length +
            '/' +
            config.questionCount +
            ' câu hỏi hợp lệ không trùng lặp trong phạm vi đã chọn.',
        });
      }
    }

    var shuffledRaw = seededShuffle(selectedRaw, rng);
    var questions = shuffledRaw.map(function (q, idx) {
      var canShuffleOpts =
        Boolean(config.shuffleOptions) &&
        (q.type === 'single_choice' || q.type === 'multiple_choice') &&
        !isOptionOrderSensitive(q);
      var opts = canShuffleOpts ? seededShuffle(q.options, rng) : q.options;
      return toSnapshot(q, idx, opts);
    });

    var actualStratumDistribution = emptyStratumWeights();
    var actualTopicDistribution = {};
    var actualTagDistribution = {};
    var actualTypeDistribution = {};
    var gradableCount = 0;

    for (var qIdx = 0; qIdx < questions.length; qIdx += 1) {
      var qSnap = questions[qIdx];
      actualStratumDistribution[qSnap.stratum] =
        (actualStratumDistribution[qSnap.stratum] || 0) + 1;
      actualTopicDistribution[qSnap.topic] =
        (actualTopicDistribution[qSnap.topic] || 0) + 1;
      actualTagDistribution[qSnap.tag] = (actualTagDistribution[qSnap.tag] || 0) + 1;
      actualTypeDistribution[qSnap.type] = (actualTypeDistribution[qSnap.type] || 0) + 1;
      if (Grading.isQuestionGradable(qSnap)) gradableCount += 1;
    }

    return {
      questions: questions,
      seed: seed,
      referenceSources: refDist.referenceSources,
      targetDistribution: targetDistribution,
      actualStratumDistribution: actualStratumDistribution,
      actualTopicDistribution: actualTopicDistribution,
      actualTagDistribution: actualTagDistribution,
      actualTypeDistribution: actualTypeDistribution,
      requestedCount: config.questionCount,
      actualCount: questions.length,
      gradableCount: gradableCount,
      warnings: warnings,
    };
  }

  MLLab.Generator = {
    createSeededRandom: createSeededRandom,
    generateRandomSeed: generateRandomSeed,
    seededShuffle: seededShuffle,
    buildDuplicateKey: buildDuplicateKey,
    computeReferenceDistribution: computeReferenceDistribution,
    largestRemainderAllocation: largestRemainderAllocation,
    selectOriginalExam: selectOriginalExam,
    generateMockExam: generateMockExam,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MLLab.Generator;
  }
})(typeof window !== 'undefined' ? window : globalThis);
