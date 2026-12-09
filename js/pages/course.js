(async function () {
  const $ = (id) => document.getElementById(id);
  const say = (t, k) => { $('msg').textContent = t; $('msg').className = 'msg ' + (k || ''); };
  if (!db) return say('Supabase is not connected yet. Open js/config.js and paste your project URL and public key.', 'err');
  const session = await requireSession();
  if (!session) return;

  const q = new URLSearchParams(location.search);
  const level = q.get('level'), courseId = q.get('course');
  const { data: sim } = await db.from('simulations').select('*')
    .eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!sim || sim.decision !== 'continue') return location.replace('simulation.html');

  const courses = await (await fetch('../data/courses-' + sim.major_id + '.json')).json();
  const { data: rows } = await db.from('course_feedback').select('level,course_id').eq('sim_id', sim.id);
  const done = new Set((rows || []).map((r) => r.level + ':' + r.course_id));
  const levelDone = (k) => (courses[k] || []).every((c) => done.has(k + ':' + c.id));
  const open = level === 'basic' || (level === 'medium' && levelDone('basic')) || (level === 'deep' && levelDone('basic') && levelDone('medium'));
  const course = (courses[level] || []).find((c) => c.id === courseId);
  if (!course || !open) return location.replace('simulation.html');

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const button = (label, cls, fn) => { const b = el('button', 'btn ' + (cls || ''), label); b.type = 'button'; b.onclick = fn; return b; };
  const choiceSet = (name, legend, options) => {
    const fs = el('fieldset', 'status');
    fs.append(el('legend', '', legend));
    options.forEach((o) => {
      const l = el('label', 'opt');
      const r = document.createElement('input');
      r.type = 'radio'; r.name = name; r.value = o;
      l.append(r, el('span', '', o));
      fs.append(l);
    });
    return fs;
  };
  const pick = (n) => { const x = document.querySelector('input[name=' + n + ']:checked'); return x ? x.value : null; };
  const setStep = (n) => {
    document.querySelectorAll('.steps li').forEach((li, i) => li.classList.toggle('on', i === n - 1));
    say('');
    window.scrollTo(0, 0);
  };

  $('crumb').textContent = level.toUpperCase() + ' LEVEL';
  $('title').textContent = course.title;
  const body = $('body');

  function lessonSlides(container, startTask) {
    const slides = [
      { ...course.introduction[0], paragraphs: [course.overview, ...course.introduction[0].paragraphs] },
      ...course.introduction.slice(1),
      { title: 'What this class covers', topics: course.courseMap },
      { title: course.lesson.title, paragraphs: course.lesson.paragraphs },
      ...course.lesson.sections,
      { title: 'In a real classroom', paragraphs: [course.realWorld] }
    ];
    const panel = el('section', 'lesson-slide');
    const count = el('p', 'hint');
    const heading = el('h2');
    heading.tabIndex = -1;
    const material = el('div');
    let index = 0;
    const back = button('Back', 'alt', () => {
      index -= 1;
      render(true);
    });
    const next = button('Next', '', () => {
      if (index === slides.length - 1) {
        if (startTask) task();
        return;
      }
      index += 1;
      render(true);
    });

    function render(moveFocus) {
      const { title, paragraphs, topics, reveal } = slides[index];
      count.textContent = 'Lesson · ' + (index + 1) + ' / ' + slides.length;
      heading.textContent = title;
      heading.setAttribute('aria-label', title + ', page ' + (index + 1) + ' of ' + slides.length);
      material.replaceChildren();
      if (topics) {
        const list = el('dl', 'study-topics');
        topics.forEach(({ title, text }) => list.append(el('dt', '', title), el('dd', '', text)));
        material.append(list);
      }
      paragraphs?.forEach((paragraph) => material.append(el('p', 'para', paragraph)));
      if (reveal) {
        const answer = el('details', 'lesson-reference');
        answer.append(el('summary', '', 'Show the answer'), el('p', 'para', reveal));
        material.append(answer);
      }
      back.disabled = index === 0;
      const last = index === slides.length - 1;
      next.disabled = last && !startTask;
      next.textContent = last && startTask ? 'Try the task' : 'Next';
      if (moveFocus) heading.focus();
    }

    const controls = el('div', 'row2 lesson-slide-nav');
    controls.append(back, next);
    panel.append(count, heading, material, controls);
    container.append(panel);
    render(false);
  }

  function lesson() {
    setStep(1);
    body.replaceChildren();
    if (course.introduction?.length) {
      lessonSlides(body, true);
      return;
    }
    body.append(el('p', 'lede', course.overview), el('h2', '', course.lesson.title));
    course.lesson.paragraphs.forEach((p) => body.append(el('p', 'para', p)));
    const rw = el('div', 'fact');
    rw.append(el('b', '', 'In real life: '), document.createTextNode(course.realWorld));
    body.append(rw, button('Try the task', '', task));
  }

  let releaseRecording = () => {};

  function audioPlayer(path, label) {
    const audio = el('audio', 'course-audio');
    const status = el('p', 'hint');
    status.setAttribute('role', 'status');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.setAttribute('aria-label', label);
    audio.addEventListener('error', () => {
      audio.hidden = true;
      status.textContent = 'Audio unavailable. You can skip this task and go to feedback.';
    });
    audio.src = '../assets/' + path;
    const group = el('div');
    group.append(audio, status);
    return group;
  }

  function pronunciationQuestion(name, heading, item, explanation) {
    const section = el('section', 'pronunciation-round');
    const result = el('p', 'hint');
    result.setAttribute('aria-live', 'polite');
    const choices = choiceSet(name, item.ask || item.question, item.options);
    choices.addEventListener('change', () => { result.textContent = explanation; });
    section.append(el('h3', '', heading));
    if (item.intro) section.append(el('p', 'para', item.intro));
    section.append(audioPlayer(item.audio, heading), choices, result);
    body.append(section);
    return section;
  }

  function recordingPractice(model) {
    const section = el('section', 'pronunciation-round');
    const status = el('p', 'hint', 'Optional. Your recording stays on this device for this session.');
    status.setAttribute('role', 'status');
    const playback = el('audio', 'course-audio');
    playback.controls = true;
    playback.hidden = true;
    playback.setAttribute('aria-label', 'Your recording');
    let recorder, stream, url;
    let active = true;

    function releaseMic() {
      stream?.getTracks().forEach((track) => track.stop());
      stream = undefined;
    }

    function clearPlayback() {
      playback.pause();
      playback.removeAttribute('src');
      playback.hidden = true;
      if (url) URL.revokeObjectURL(url);
      url = undefined;
    }

    function dispose() {
      active = false;
      if (recorder?.state === 'recording') recorder.stop();
      releaseMic();
      clearPlayback();
      window.removeEventListener('pagehide', dispose);
    }

    releaseRecording = dispose;
    window.addEventListener('pagehide', dispose);

    const record = button('Record', 'alt', async () => {
      if (recorder?.state === 'recording') {
        record.disabled = true;
        recorder.stop();
        releaseMic();
        return;
      }

      record.disabled = true;
      try {
        const input = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          input.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = input;
        recorder = new MediaRecorder(stream);
        const chunks = [];
        recorder.addEventListener('dataavailable', (event) => {
          if (event.data.size) chunks.push(event.data);
        });
        recorder.addEventListener('stop', () => {
          releaseMic();
          if (!active) return;
          if (chunks.length) {
            url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
            playback.src = url;
            playback.hidden = false;
            status.textContent = 'Play your recording and compare it with the example.';
          } else {
            status.textContent = 'No audio was recorded. Try again or continue.';
          }
          record.textContent = 'Record again';
          record.disabled = false;
        });
        clearPlayback();
        recorder.start();
        status.textContent = 'Recording…';
        record.textContent = 'Stop recording';
      } catch (error) {
        releaseMic();
        status.textContent = 'Microphone unavailable. You can continue without recording.';
      }
      record.disabled = false;
    });

    section.append(el('h3', '', 'Say it yourself'), el('p', 'para', 'Listen and try saying “' + model.word + '”.'),
      audioPlayer(model.audio, 'Example pronunciation'));
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      section.append(record, status, playback);
    } else {
      status.textContent = 'Recording is unavailable in this browser or connection.';
      section.append(status);
    }
    body.append(section);
  }

  function pronunciationTask(task) {
    const rounds = task.rounds.map((round, index) => {
      const name = 'pronunciation-' + index;
      const answer = 'The word was “' + (round.word || round.answer) + '”. ' + round.ipa;
      pronunciationQuestion(name, 'Round ' + (index + 1) + ' of ' + task.rounds.length, round, answer);
      return name;
    });
    if (task.speak) recordingPractice(task.speak);
    if (task.diagnose) {
      const section = pronunciationQuestion('teacher-ear', 'Teacher’s Ear', task.diagnose, task.diagnose.explain);
      const label = el('label', 'field', task.diagnose.actionPrompt);
      const answer = el('textarea');
      answer.maxLength = 500;
      label.append(answer);
      section.append(label);
      rounds.push('teacher-ear');
    }
    return () => rounds.every((name) => pick(name));
  }

  function task() {
    setStep(2);
    const t = course.task;
    body.replaceChildren(el('h2', '', 'Your task'));
    if (t.poemFile) {
      const poem = el('blockquote', 'poem', 'Loading the poem...');
      body.append(poem);
      fetch('../data/' + t.poemFile).then((r) => r.text()).then((x) => { poem.textContent = x.trim(); })
        .catch(() => { poem.textContent = 'The poem could not be loaded.'; });
    }
    body.append(el('p', 'para', t.prompt),
      el('p', 'hint', 'Not graded. There is no wrong answer, and your answer is not saved.'));
    if (course.introduction?.length) {
      const reference = el('details', 'lesson-reference');
      reference.append(el('summary', '', 'Review the lesson'));
      lessonSlides(reference, false);
      body.append(reference);
    }
    let hasAnswer;
    if (t.kind === 'choice') {
      body.append(choiceSet('t', 'Choose one', t.options));
      hasAnswer = () => !!pick('t');
    } else if (t.kind === 'pronounce') {
      hasAnswer = pronunciationTask(t);
    } else {
      const l = el('label', 'field', 'Your answer');
      const ta = document.createElement('textarea');
      ta.maxLength = 800;
      l.append(ta);
      body.append(l);
      hasAnswer = () => ta.value.trim().length > 2;
    }
    const row = el('div', 'row2');
    const submit = button('Submit', '', () => {
      if (!hasAnswer()) return say('Add an answer first, or skip the task.', 'err');
      say('');
      row.remove();
      body.append(el('div', 'fact', t.note), button('Continue to feedback', '', feedback));
    });
    if (t.kind === 'pronounce') {
      submit.disabled = true;
      body.querySelectorAll('.pronunciation-round fieldset').forEach((choices) => {
        choices.addEventListener('change', () => { submit.disabled = !hasAnswer(); });
      });
    }
    row.append(button('Skip task', 'alt', feedback), submit);
    body.append(row);
  }

  function feedback() {
    releaseRecording();
    setStep(3);
    let stars = 0;
    body.replaceChildren(el('h2', '', 'How did it feel?'), el('p', 'hint', 'This is the most important part. Your feelings, not your answers, shape your report.'));
    body.append(el('p', 'ask', 'How much did you enjoy this class?'));
    const st = el('div');
    st.id = 'stars';
    const btns = [];
    for (let i = 1; i <= 5; i++) {
      const b = el('button', '', '★');
      b.type = 'button';
      b.setAttribute('aria-label', i + (i === 1 ? ' star' : ' stars'));
      b.onclick = () => { stars = i; btns.forEach((x, j) => x.classList.toggle('on', j < i)); };
      btns.push(b);
      st.append(b);
    }
    body.append(st);

    const l = el('label', 'field', 'What did you enjoy, or not enjoy, about the lesson?');
    const ta = document.createElement('textarea');
    ta.maxLength = 600;
    l.append(ta);
    body.append(l,
      choiceSet('q2', 'How did the task feel?', ['Fun', 'Okay', 'Stressful', 'Boring']),
      choiceSet('q3', 'Does this kind of task suit you?', ['Yes', 'Maybe', 'Not really']),
      choiceSet('q4', 'After this class, you feel...', ['More interested', 'About the same', 'More doubtful']));

    const save = button('Save and go back to levels', '', async () => {
      const enjoyed = ta.value.trim();
      if (!stars) return say('Tap a star to rate this class.', 'err');
      if (enjoyed.length < 3) return say('Tell us a little about what you enjoyed or did not enjoy.', 'err');
      if (!pick('q2') || !pick('q3') || !pick('q4')) return say('Answer all the questions.', 'err');
      save.disabled = true;
      say('Saving...');
      const { error } = await db.from('course_feedback').upsert({
        sim_id: sim.id, level, course_id: course.id, stars,
        answers: { enjoyed, task_feel: pick('q2'), suits_me: pick('q3'), after_feeling: pick('q4') }
      }, { onConflict: 'sim_id,level,course_id' });
      save.disabled = false;
      if (error) return say('Could not save. ' + friendly(error), 'err');
      location.href = 'simulation.html';
    });
    body.append(save);
  }

  lesson();
})();