// =====================================================
// FOLHA-HORAS.JS
// =====================================================

window.initFolhaHoras = async function () {
  if (!window.supabaseClient) {
    showMessage("❌ Supabase não inicializado", "danger");
    return;
  }

  const supabase = window.supabaseClient;

  // =====================================================
  // ELEMENTOS DOM
  // =====================================================
  const novoFuncionarioNome     = document.getElementById("novoFuncionarioNome");
  const novoFuncionarioCargo    = document.getElementById("novoFuncionarioCargo");
  const btnAdicionarFuncionario = document.getElementById("btnAdicionarFuncionario");
  const funcionariosBody        = document.getElementById("funcionariosBody");

  const inputMesInicio          = document.getElementById("selectMesInicio");
  const inputMesFim             = document.getElementById("selectMesFim");
  const inputAno                = document.getElementById("selectAno");
  const mesInicioDropdown       = document.getElementById("mesInicioDropdown");
  const mesFimDropdown          = document.getElementById("mesFimDropdown");
  const anoDropdown             = document.getElementById("anoDropdown");

  const inputFuncionarios       = document.getElementById("selectFuncionarios");
  const funcionariosDropdown    = document.getElementById("funcionariosDropdown");
  const btnGerarFolhas          = document.getElementById("btnGerarFolhas");
  const btnGerarPDF             = document.getElementById("btnGerarPDF");
  const btnGerarCalendarioImprimir = document.getElementById("btnGerarCalendarioImprimir");
  const btnGerarCalendarioPDF      = document.getElementById("btnGerarCalendarioPDF");
  const areaImpressao           = document.getElementById("areaImpressao");

  // =====================================================
  // ESTADO
  // =====================================================
  let funcionarios = [];
  let funcionariosSelecionados = new Set();

  const TOAST_PROGRESSO_ID = "toast-progresso-geracao";

  const MESES_PT = [
    "", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];
  const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const DIAS_SEMANA_CAL = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

  const HORA_MANHA_ENTRADA = "08:30";
  const HORA_MANHA_SAIDA   = "12:00";
  const HORA_TARDE_ENTRADA = "13:30";
  const HORA_TARDE_SAIDA   = "18:00";

  // =====================================================
  // FERIADOS NACIONAIS DE PORTUGAL (fixos + móveis)
  // =====================================================
  function calcularPascoa(ano) {
    // Algoritmo de Meeus/Jones/Butcher
    const a = ano % 19;
    const b = Math.floor(ano / 100);
    const c = ano % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31);
    const dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia);
  }

  function chaveData(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // Escapa texto para o inserir em HTML com segurança
  function escapeHTML(txt) {
    return String(txt)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // Devolve Map { "YYYY-MM-DD" => "Nome do feriado" }
  function getFeriadosPortugal(ano) {
    const pascoa = calcularPascoa(ano);

    // Sexta-feira Santa (2 dias antes da Páscoa)
    const sextaSanta = new Date(pascoa);
    sextaSanta.setDate(pascoa.getDate() - 2);

    // Corpo de Deus (60 dias após a Páscoa)
    const corpoDeus = new Date(pascoa);
    corpoDeus.setDate(pascoa.getDate() + 60);

    const feriados = new Map();
    const add = (d, nome) => feriados.set(chaveData(d), nome);

    // Fixos
    add(new Date(ano, 0, 1),   "Ano Novo");
    add(new Date(ano, 3, 25),  "Dia da Liberdade");
    add(new Date(ano, 4, 1),   "Dia do Trabalhador");
    add(new Date(ano, 5, 10),  "Dia de Portugal");
    add(new Date(ano, 7, 15),  "Assunção de Nossa Senhora");
    add(new Date(ano, 9, 5),   "Implantação da República");
    add(new Date(ano, 10, 1),  "Todos os Santos");
    add(new Date(ano, 11, 1),  "Restauração da Independência");
    add(new Date(ano, 11, 8),  "Imaculada Conceição");
    add(new Date(ano, 11, 25), "Natal");

    // Móveis
    add(sextaSanta, "Sexta-feira Santa");
    add(pascoa,     "Domingo de Páscoa");
    add(corpoDeus,  "Corpo de Deus");

    return feriados;
  }

  // =====================================================
  // ESTADO DOS DROPDOWNS DE PERÍODO
  // =====================================================
  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1;

  let mesInicioSelecionado = mesAtual;
  let mesFimSelecionado    = mesAtual;
  let anoSelecionado       = anoAtual;

  const MESES_DATA = MESES_PT.slice(1).map((nome, i) => ({ display: nome, value: i + 1 }));

  const anosData = [];
  for (let a = anoAtual - 2; a <= anoAtual + 2; a++) {
    anosData.push({ display: String(a), value: a });
  }

  // =====================================================
  // FERIADOS — PRÉ-VISUALIZAÇÃO / EDIÇÃO
  // =====================================================
  const FERIADOS_EXTRA_KEY = "fh-feriados-extra";
  let feriadosExtra = {};              // { "YYYY-MM-DD": "descrição" } (guardado no browser)
  try {
    feriadosExtra = JSON.parse(localStorage.getItem(FERIADOS_EXTRA_KEY) || "{}");
  } catch (e) {
    feriadosExtra = {};
  }

  let feriadosDesmarcados = new Set(); // feriados nacionais que o utilizador NÃO quer
  // Resultado final usado na geração das folhas:
  // { "YYYY-MM-DD" => texto a mostrar na folha }
  //   - feriado nacional -> "Feriado"
  //   - feriado extra    -> a descrição escrita pelo utilizador
  let feriadosConfirmados = new Map();

  function guardarFeriadosExtra() {
    try {
      localStorage.setItem(FERIADOS_EXTRA_KEY, JSON.stringify(feriadosExtra));
    } catch (e) { /* ignora */ }
  }

  // Lista ordenada de feriados dentro do período selecionado
  function listarFeriadosDoPeriodo() {
    const ano = anoSelecionado;
    const base = getFeriadosPortugal(ano);
    const lista = [];

    base.forEach((nome, chave) => {
      const mes = parseInt(chave.slice(5, 7), 10);
      if (mes >= mesInicioSelecionado && mes <= mesFimSelecionado) {
        lista.push({ chave, nome, custom: false });
      }
    });

    Object.entries(feriadosExtra).forEach(([chave, nome]) => {
      const a = parseInt(chave.slice(0, 4), 10);
      const m = parseInt(chave.slice(5, 7), 10);
      if (a === ano && m >= mesInicioSelecionado && m <= mesFimSelecionado && !base.has(chave)) {
        lista.push({ chave, nome, custom: true });
      }
    });

    return lista.sort((x, y) => x.chave.localeCompare(y.chave));
  }

  function renderListaFeriados() {
    const cont = document.getElementById("feriadosLista");
    const lista = listarFeriadosDoPeriodo();

    document.getElementById("feriadosPeriodoLabel").textContent =
      MESES_PT[mesInicioSelecionado] +
      (mesInicioSelecionado !== mesFimSelecionado ? ` a ${MESES_PT[mesFimSelecionado]}` : "") +
      ` de ${anoSelecionado} — desmarca os que não queres como feriado.`;

    if (!lista.length) {
      cont.innerHTML = `<div class="text-muted small">Sem feriados neste período. Podes adicionar dias abaixo.</div>`;
      return;
    }

    cont.innerHTML = "";
    lista.forEach(f => {
      const [a, m, d] = f.chave.split("-").map(Number);
      const diaSemana = DIAS_SEMANA[new Date(a, m - 1, d).getDay()];
      const fimSemana = diaSemana === "Sáb" || diaSemana === "Dom";
      const checked = !feriadosDesmarcados.has(f.chave);

      const row = document.createElement("div");
      row.className = "d-flex align-items-center gap-2 py-1 border-bottom";
      row.innerHTML = `
        <input type="checkbox" class="form-check-input mt-0" data-chave="${f.chave}" ${checked ? "checked" : ""}>
        <span style="min-width:78px">
          <strong>${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}</strong>
          <span class="text-muted small">${diaSemana}</span>
        </span>
        <span class="flex-grow-1">
          ${escapeHTML(f.nome)}
          ${f.custom ? '<span class="badge text-bg-info">extra</span>' : ""}
          ${fimSemana ? '<span class="text-muted small">(fim de semana)</span>' : ""}
        </span>
        ${f.custom
          ? `<button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" data-remover="${f.chave}" title="Remover">
               <i class="bi bi-trash"></i>
             </button>`
          : ""}
      `;
      cont.appendChild(row);
    });
  }

  document.getElementById("feriadosLista").addEventListener("change", (e) => {
    const chave = e.target.dataset.chave;
    if (!chave) return;
    if (e.target.checked) feriadosDesmarcados.delete(chave);
    else feriadosDesmarcados.add(chave);
  });

  document.getElementById("feriadosLista").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remover]");
    if (!btn) return;
    delete feriadosExtra[btn.dataset.remover];
    guardarFeriadosExtra();
    renderListaFeriados();
  });

  document.getElementById("btnAddFeriado").addEventListener("click", () => {
    const dataEl = document.getElementById("feriadoNovoData");
    const nomeEl = document.getElementById("feriadoNovoNome");
    const chave = dataEl.value; // YYYY-MM-DD
    const nome = nomeEl.value.trim() || "Feriado";

    if (!chave) {
      showMessage("⚠️ Escolhe a data", "warning");
      return;
    }

    const a = parseInt(chave.slice(0, 4), 10);
    const m = parseInt(chave.slice(5, 7), 10);
    if (a !== anoSelecionado || m < mesInicioSelecionado || m > mesFimSelecionado) {
      showMessage("⚠️ A data tem de estar dentro do período selecionado", "warning");
      return;
    }

    if (getFeriadosPortugal(a).has(chave)) {
      feriadosDesmarcados.delete(chave); // já é nacional: apenas volta a marcar
    } else {
      feriadosExtra[chave] = nome;
      guardarFeriadosExtra();
    }

    dataEl.value = "";
    nomeEl.value = "";
    renderListaFeriados();
  });

  // Abre a janela de feriados. Devolve Promise<boolean> (true = confirmado)
  function confirmarFeriados() {
    return new Promise((resolve) => {
      const el = document.getElementById("feriadosModal");
      const modal = bootstrap.Modal.getOrCreateInstance(el);
      let decidido = false;

      // Limita o seletor de data ao período escolhido
      const dataInput = document.getElementById("feriadoNovoData");
      const ultimoDia = new Date(anoSelecionado, mesFimSelecionado, 0).getDate();
      dataInput.min = `${anoSelecionado}-${String(mesInicioSelecionado).padStart(2, "0")}-01`;
      dataInput.max = `${anoSelecionado}-${String(mesFimSelecionado).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`;

      renderListaFeriados();

      document.getElementById("btnFeriadosConfirmar").onclick = () => {
        decidido = true;
        // Nacional -> "Feriado" | Extra -> descrição escrita pelo utilizador
        feriadosConfirmados = new Map(
          listarFeriadosDoPeriodo()
            .filter(f => !feriadosDesmarcados.has(f.chave))
            .map(f => [f.chave, f.custom ? f.nome : "Feriado"])
        );
        modal.hide();
        resolve(true);
      };
      document.getElementById("btnFeriadosCancelar").onclick = () => modal.hide();

      el.addEventListener("hidden.bs.modal", () => {
        if (!decidido) resolve(false);
      }, { once: true });

      modal.show();
    });
  }

  // =====================================================
  // SETUP DROPDOWN SIMPLES
  // =====================================================
  function setupSimpleDropdown(inputEl, dropdownEl, getData, valorInicial, onSelect) {
    let estadoAtual = valorInicial;
    let currentFocus = -1;

    const data = typeof getData === "function" ? getData() : getData;
    const inicial = data.find(d => d.value === estadoAtual);
    if (inicial) inputEl.value = inicial.display;

    function closeDropdown() {
      dropdownEl.classList.remove("show");
      dropdownEl.innerHTML = "";
      currentFocus = -1;
    }

    function openDropdown() {
      const currentData = typeof getData === "function" ? getData() : getData;
      dropdownEl.innerHTML = "";
      currentData.forEach((item) => {
        const div = document.createElement("div");
        div.className = "autocomplete-item";
        if (item.value === estadoAtual) div.classList.add("autocomplete-active");
        div.textContent = item.display;
        div.addEventListener("click", (e) => {
          e.stopPropagation();
          inputEl.value = item.display;
          estadoAtual = item.value;
          onSelect(item.value);
          closeDropdown();
        });
        dropdownEl.appendChild(div);
      });
      dropdownEl.classList.add("show");

      const ativo = dropdownEl.querySelector(".autocomplete-active");
      if (ativo) setTimeout(() => ativo.scrollIntoView({ block: "nearest" }), 0);
    }

    inputEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (dropdownEl.classList.contains("show")) {
        closeDropdown();
      } else {
        document.querySelectorAll(".autocomplete-dropdown.show").forEach(d => {
          if (d !== dropdownEl) { d.classList.remove("show"); d.innerHTML = ""; }
        });
        openDropdown();
      }
    });

    inputEl.addEventListener("keydown", (e) => {
      const items = dropdownEl.getElementsByClassName("autocomplete-item");
      if (!dropdownEl.classList.contains("show")) { openDropdown(); return; }

      if (e.keyCode === 40) {
        e.preventDefault();
        currentFocus = Math.min(currentFocus + 1, items.length - 1);
      } else if (e.keyCode === 38) {
        e.preventDefault();
        currentFocus = Math.max(currentFocus - 1, 0);
      } else if (e.keyCode === 13 && currentFocus >= 0) {
        e.preventDefault();
        items[currentFocus].click();
        return;
      } else if (e.keyCode === 27) {
        closeDropdown();
        return;
      }

      Array.from(items).forEach((el, i) =>
        el.classList.toggle("autocomplete-active", i === currentFocus)
      );
      if (items[currentFocus]) items[currentFocus].scrollIntoView({ block: "nearest" });
    });

    document.addEventListener("click", (e) => {
      if (!dropdownEl.contains(e.target) && e.target !== inputEl) closeDropdown();
    });

    // Retorna função para forçar atualização do valor exibido
    return {
      setValue(val) {
        estadoAtual = val;
        const currentData = typeof getData === "function" ? getData() : getData;
        const item = currentData.find(d => d.value === val);
        if (item) inputEl.value = item.display;
      }
    };
  }

  // Mês início: todos os meses disponíveis
  const ctrlMesInicio = setupSimpleDropdown(
    inputMesInicio, mesInicioDropdown,
    MESES_DATA,
    mesInicioSelecionado,
    (v) => {
      mesInicioSelecionado = v;
      // Se mesFim ficou antes do novo início, corrige
      if (mesFimSelecionado < v) {
        mesFimSelecionado = v;
        ctrlMesFim.setValue(v);
      }
    }
  );

  // Mês fim: só meses >= mesInicioSelecionado
  const ctrlMesFim = setupSimpleDropdown(
    inputMesFim, mesFimDropdown,
    () => MESES_DATA.filter(m => m.value >= mesInicioSelecionado),
    mesFimSelecionado,
    (v) => { mesFimSelecionado = v; }
  );

  setupSimpleDropdown(inputAno, anoDropdown, anosData, anoSelecionado, (v) => { anoSelecionado = v; });

  // =====================================================
  // SETUP DROPDOWN MULTI-SELEÇÃO (FUNCIONÁRIOS)
  // =====================================================
  let multiDropdownInitialized = false;

  function setupMultiDropdown() {
    if (multiDropdownInitialized) return;
    multiDropdownInitialized = true;

    function closeDropdown() {
      funcionariosDropdown.classList.remove("show");
      funcionariosDropdown.innerHTML = "";
    }

    function openDropdown() {
      funcionariosDropdown.innerHTML = "";

      const todosChecked = funcionarios.length > 0 && funcionarios.every(f => funcionariosSelecionados.has(f.id));
      const divTodos = document.createElement("div");
      divTodos.className = "autocomplete-item fh-autocomplete-item-check";
      divTodos.innerHTML = `<span class="fh-multi-check-icon">${todosChecked ? "✓" : ""}</span><strong>Todos</strong>`;
      divTodos.addEventListener("click", (e) => {
        e.stopPropagation();
        if (todosChecked) {
          funcionariosSelecionados.clear();
        } else {
          funcionarios.forEach(f => funcionariosSelecionados.add(f.id));
        }
        atualizarInputFuncionarios();
        openDropdown();
      });
      funcionariosDropdown.appendChild(divTodos);

      const sep = document.createElement("div");
      sep.style.cssText = "border-top: 1px solid #e0e0e0; margin: 2px 0;";
      funcionariosDropdown.appendChild(sep);

      funcionarios.forEach(f => {
        const checked = funcionariosSelecionados.has(f.id);
        const div = document.createElement("div");
        div.className = "autocomplete-item fh-autocomplete-item-check";
        div.innerHTML = `<span class="fh-multi-check-icon">${checked ? "✓" : ""}</span>${f.nome}`;
        div.addEventListener("click", (e) => {
          e.stopPropagation();
          if (funcionariosSelecionados.has(f.id)) {
            funcionariosSelecionados.delete(f.id);
          } else {
            funcionariosSelecionados.add(f.id);
          }
          atualizarInputFuncionarios();
          openDropdown();
        });
        funcionariosDropdown.appendChild(div);
      });

      funcionariosDropdown.classList.add("show");
    }

    inputFuncionarios.addEventListener("click", (e) => {
      e.stopPropagation();
      if (funcionariosDropdown.classList.contains("show")) {
        closeDropdown();
      } else {
        document.querySelectorAll(".autocomplete-dropdown.show").forEach(d => {
          if (d !== funcionariosDropdown) { d.classList.remove("show"); d.innerHTML = ""; }
        });
        openDropdown();
      }
    });

    document.addEventListener("click", (e) => {
      if (!funcionariosDropdown.contains(e.target) && e.target !== inputFuncionarios) closeDropdown();
    });
  }

  // =====================================================
  // ATUALIZAR TEXTO DO INPUT DE FUNCIONÁRIOS
  // =====================================================
  function atualizarInputFuncionarios() {
    const sel = funcionarios.filter(f => funcionariosSelecionados.has(f.id));
    if (sel.length === 0) {
      inputFuncionarios.value = "Nenhum selecionado";
    } else if (sel.length === funcionarios.length) {
      inputFuncionarios.value = "Todos (" + funcionarios.length + ")";
    } else if (sel.length === 1) {
      inputFuncionarios.value = sel[0].nome;
    } else {
      inputFuncionarios.value = sel.length + " selecionados";
    }
  }

  // =====================================================
  // CARREGAR FUNCIONÁRIOS
  // =====================================================
  async function carregarFuncionarios() {
    try {
      const { data, error } = await supabase
        .from("funcionarios")
        .select("*")
        .order("nome", { ascending: true });
      if (error) throw error;
      funcionarios = data || [];
      renderTabelaFuncionarios();
      renderDropdownFuncionarios();
    } catch (err) {
      showMessage("❌ Erro ao carregar funcionários: " + err.message, "danger");
    }
  }

  // =====================================================
  // RENDERIZAR DROPDOWN DE FUNCIONÁRIOS
  // =====================================================
  function renderDropdownFuncionarios() {
    if (funcionariosSelecionados.size === 0) {
      funcionarios.forEach(f => funcionariosSelecionados.add(f.id));
    } else {
      funcionarios.forEach(f => funcionariosSelecionados.add(f.id));
      const ids = new Set(funcionarios.map(f => f.id));
      for (const id of funcionariosSelecionados) {
        if (!ids.has(id)) funcionariosSelecionados.delete(id);
      }
    }
    atualizarInputFuncionarios();
    setupMultiDropdown();
  }

  // =====================================================
  // RENDERIZAR TABELA DE FUNCIONÁRIOS
  // =====================================================
  function renderTabelaFuncionarios() {
    if (!funcionarios.length) {
      funcionariosBody.innerHTML = `<tr><td colspan="4" class="text-muted">Nenhum funcionário registado</td></tr>`;
      return;
    }

    funcionariosBody.innerHTML = "";
    funcionarios.forEach(f => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${f.nome}</td>
        <td>${f.cargo || ""}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary me-1"
            title="Editar" data-id="${f.id}" data-nome="${f.nome}" data-cargo="${f.cargo || ""}">
            <i class="bi bi-pencil"></i>
          </button>
          <button class="btn btn-sm btn-outline-danger"
            title="Eliminar" data-id="${f.id}" data-nome="${f.nome}">
            <i class="bi bi-trash"></i>
          </button>
        </td>
      `;
      funcionariosBody.appendChild(tr);
    });
  }

  // =====================================================
  // ADICIONAR FUNCIONÁRIO
  // =====================================================
  btnAdicionarFuncionario.addEventListener("click", async () => {
    const nome  = novoFuncionarioNome.value.trim();
    const cargo = novoFuncionarioCargo.value.trim() || null;

    if (!nome) {
      showMessage("⚠️ O nome é obrigatório", "warning");
      novoFuncionarioNome.focus();
      return;
    }

    const jaExiste = funcionarios.some(f => f.nome.toLowerCase() === nome.toLowerCase());
    if (jaExiste) {
      showMessage("⚠️ Já existe um funcionário com esse nome", "warning");
      novoFuncionarioNome.focus();
      return;
    }

    try {
      showMessage("⏳ A adicionar funcionário...", "info");
      const { error } = await supabase
        .from("funcionarios")
        .insert([{ nome, cargo }]);
      if (error) throw error;

      showMessage("✅ Funcionário adicionado!", "success");
      novoFuncionarioNome.value = "";
      novoFuncionarioCargo.value = "";
      await carregarFuncionarios();
    } catch (err) {
      showMessage("❌ Erro: " + err.message, "danger");
    }
  });

  document.getElementById("btnSalvarEdicaoFuncionario").addEventListener("click", async () => {
    const id    = parseInt(document.getElementById("editFuncId").value);
    const nome  = document.getElementById("editFuncNome").value.trim();
    const cargo = document.getElementById("editFuncCargo").value.trim() || null;

    if (!nome) {
      showMessage("⚠️ O nome é obrigatório", "warning");
      return;
    }

    const jaExiste = funcionarios.some(f => f.nome.toLowerCase() === nome.toLowerCase() && f.id !== id);
    if (jaExiste) {
      showMessage("⚠️ Já existe um funcionário com esse nome", "warning");
      return;
    }

    try {
      const { error } = await supabase
        .from("funcionarios")
        .update({ nome, cargo })
        .eq("id", id);

      if (error) throw error;

      showMessage("✅ Funcionário atualizado!", "success");
      bootstrap.Offcanvas.getInstance(document.getElementById("editFuncionarioOffcanvas")).hide();
      await carregarFuncionarios();
    } catch (err) {
      showMessage("❌ Erro: " + err.message, "danger");
    }
  });

  // =====================================================
  // AÇÕES NA TABELA
  // =====================================================
  funcionariosBody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const id = parseInt(btn.dataset.id);

    if (btn.title === "Editar") {
      document.getElementById("editFuncId").value = id;
      document.getElementById("editFuncNome").value = btn.dataset.nome;
      document.getElementById("editFuncCargo").value = btn.dataset.cargo;
      const offcanvas = new bootstrap.Offcanvas(document.getElementById("editFuncionarioOffcanvas"));
      offcanvas.show();
      return;
    }

    if (btn.title === "Eliminar") {
      const nome = btn.dataset.nome;
      if (!confirm(`Eliminar o funcionário "${nome}"? Todas as folhas de horas associadas serão apagadas.`)) return;
      try {
        const { error } = await supabase.from("funcionarios").delete().eq("id", id);
        if (error) throw error;
        funcionariosSelecionados.delete(id);
        showMessage("✅ Funcionário eliminado", "success");
        await carregarFuncionarios();
      } catch (err) {
        showMessage("❌ Erro: " + err.message, "danger");
      }
    }
  });

  // =====================================================
  // GERAR HTML DE UMA FOLHA DE HORAS
  // =====================================================
  function gerarFolhaHTML(funcionario, mes, ano) {
    const nomeMes = MESES_PT[mes];
    const diasNoMes = new Date(ano, mes, 0).getDate();

    let linhas = "";
    for (let dia = 1; dia <= diasNoMes; dia++) {
      const dataDia = new Date(ano, mes - 1, dia);
      const diaSemana = dataDia.getDay();
      const nomeDiaSemana = DIAS_SEMANA[diaSemana];
      const ehFimDeSemana = diaSemana === 0 || diaSemana === 6;

      const chaveDia = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      const ehFeriado = feriadosConfirmados.has(chaveDia);
      // "Feriado" para nacionais; descrição escrita pelo utilizador para extras
      const textoFeriado = escapeHTML(feriadosConfirmados.get(chaveDia) || "Feriado");

      let classRow = "";
      let celulaHoras = "";

      if (ehFimDeSemana) {
        classRow = "row-fim-semana";
        celulaHoras = `
          <td class="col-hora"></td>
          <td class="col-hora"></td>
          <td class="col-hora"></td>
          <td class="col-hora"></td>
        `;
      } else if (ehFeriado) {
        classRow = "row-feriado";
        celulaHoras = `
          <td colspan="4" class="col-feriado-label">${textoFeriado}</td>
        `;
      } else {
        celulaHoras = `
          <td class="col-hora">${HORA_MANHA_ENTRADA}</td>
          <td class="col-hora">${HORA_MANHA_SAIDA}</td>
          <td class="col-hora">${HORA_TARDE_ENTRADA}</td>
          <td class="col-hora">${HORA_TARDE_SAIDA}</td>
        `;
      }

      linhas += `
        <tr class="${classRow}">
          <td class="col-dia"><strong>${String(dia).padStart(2, "0")}</strong></td>
          <td class="col-dia-semana">${nomeDiaSemana}</td>
          ${celulaHoras}
          <td class="col-faltas"></td>
          <td class="col-rubrica"></td>
        </tr>
      `;
    }

    return `
    <div class="folha-hora-page">

      <!-- CABEÇALHO -->
      <div class="fh-header">
        <div class="fh-header-empresa">
          <div class="empresa-nome">J Sousa &amp; Coelho Lda</div>
          <p>Rua da Indústria, nº 130</p>
          <p>4595-355 Penamaior</p>
          <p>Paços de Ferreira, Portugal</p>
        </div>
        <div class="fh-header-funcionario">
          <div class="fh-titulo">Ficha Tempo de Trabalho</div>
          <div class="fh-nome-func">${funcionario.nome}</div>
        </div>
      </div>

      <hr class="fh-divider">

      <div class="fh-mes-label">${nomeMes} de ${ano}</div>

      <table class="fh-table">
        <thead>
          <tr>
            <th class="col-dia" rowspan="2">Dia</th>
            <th class="col-dia-semana" rowspan="2">Sem.</th>
            <th colspan="2">Manhã</th>
            <th colspan="2">Tarde</th>
            <th class="col-faltas" rowspan="2">Faltas</th>
            <th class="col-rubrica" rowspan="2">Rubrica</th>
          </tr>
          <tr>
            <th class="col-hora">Entrada</th>
            <th class="col-hora">Saída</th>
            <th class="col-hora">Entrada</th>
            <th class="col-hora">Saída</th>
          </tr>
        </thead>
        <tbody>
          ${linhas}
        </tbody>
      </table>

      <div class="fh-page-footer">
        <hr class="fh-pdf-divider-legal">
        <div class="fh-pdf-footer">
          <div class="fh-pdf-footer-logo">
            <img src="assets/images/jsousacoelho_logo.png" alt="J Sousa &amp; Coelho">
          </div>
          <div class="fh-pdf-footer-divider"></div>
          <div class="fh-pdf-footer-info">
            <p class="footer-description">Telef: 255 862 343 &nbsp;|&nbsp; Fax: 255 866 206 <br>E-mail: jscoelho@sapo.pt</p>
          </div>
        </div>
      </div>

    </div>
    `;
  }

  // =====================================================
  // GERAR HTML DE UM CALENDÁRIO DE HORAS EXTRA
  // =====================================================
  function gerarCalendarioHTML(funcionario, mes, ano) {
    const nomeMes = MESES_PT[mes];
    const diasNoMes = new Date(ano, mes, 0).getDate();
    const primeiroDiaSemana = (new Date(ano, mes - 1, 1).getDay() + 6) % 7;

    const celulas = [];
    for (let i = 0; i < primeiroDiaSemana; i++) celulas.push(null);
    for (let d = 1; d <= diasNoMes; d++) celulas.push(d);
    while (celulas.length % 7 !== 0) celulas.push(null);

    let linhas = "";
    for (let semana = 0; semana < celulas.length / 7; semana++) {
      linhas += "<tr>";
      for (let col = 0; col < 7; col++) {
        const dia = celulas[semana * 7 + col];
        const domingoClass = col === 6 ? "col-domingo" : "";
        if (dia === null) {
          linhas += `<td class="cal-vazio ${domingoClass}"></td>`;
        } else if (col === 6) {
          linhas += `<td class="${domingoClass}">
            <div class="cal-dia-top-domingo"><span class="cal-dia-num">${String(dia).padStart(2, "0")}</span></div>
          </td>`;
        } else {
          linhas += `<td class="${domingoClass}">
            <div class="cal-dia-top"><span class="cal-dia-num">${String(dia).padStart(2, "0")}</span></div>
            <div class="cal-dia-bottom"></div>
          </td>`;
        }
      }
      linhas += "</tr>";
    }

    return `
    <div class="folha-calendario-page">
      <div class="fh-header">
        <div class="fh-header-empresa">
          <div class="empresa-nome">J Sousa &amp; Coelho Lda</div>
          <p>Rua da Indústria, nº 130</p>
          <p>4595-355 Penamaior</p>
          <p>Paços de Ferreira, Portugal</p>
        </div>
        <div class="fh-header-funcionario">
          <div class="fh-titulo">Registo de Horas</div>
          <div class="fh-nome-func">${funcionario.nome}</div>
        </div>
      </div>
      <hr class="fh-divider">
      <div class="fh-mes-label">${nomeMes} de ${ano}</div>
      <table class="fh-cal-table">
        <thead>
          <tr>
            ${DIAS_SEMANA_CAL.map((d, i) => `<th class="${i === 6 ? "col-domingo" : ""}">${d}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${linhas}
        </tbody>
      </table>
      <div class="fh-page-footer">
        <hr class="fh-pdf-divider-legal">
        <div class="fh-pdf-footer">
          <div class="fh-pdf-footer-logo">
            <img src="assets/images/jsousacoelho_logo.png" alt="J Sousa &amp; Coelho">
          </div>
          <div class="fh-pdf-footer-divider"></div>
          <div class="fh-pdf-footer-info">
            <p class="footer-description">Telef: 255 862 343 &nbsp;|&nbsp; Fax: 255 866 206 <br>E-mail: jscoelho@sapo.pt</p>
          </div>
        </div>
      </div>
    </div>
    `;
  }

  // =====================================================
  // GERAR CALENDÁRIOS (usa período/funcionários já selecionados)
  // =====================================================
  function gerarCalendarios() {
    const mesInicio = mesInicioSelecionado;
    const mesFim    = mesFimSelecionado;
    const ano       = anoSelecionado;

    if (mesInicio > mesFim) {
      showMessage("⚠️ O mês de início não pode ser posterior ao mês de fim", "warning");
      return;
    }

    const selecionados = getFuncionariosSelecionados();
    if (!selecionados.length) {
      showMessage("⚠️ Seleciona pelo menos um funcionário", "warning");
      return;
    }

    let html = "";
    for (let mes = mesInicio; mes <= mesFim; mes++) {
      selecionados.forEach(func => {
        html += gerarCalendarioHTML(func, mes, ano);
      });
    }

    areaImpressao.innerHTML = html;
    areaImpressao.classList.remove("d-none");

    return selecionados.length * (mesFim - mesInicio + 1);
  }

  // =====================================================
  // OBTER FUNCIONÁRIOS SELECIONADOS
  // =====================================================
  function getFuncionariosSelecionados() {
    return funcionarios.filter(f => funcionariosSelecionados.has(f.id));
  }

  // =====================================================
  // GERAR FOLHAS
  // =====================================================
  function gerarFolhas() {
    const mesInicio = mesInicioSelecionado;
    const mesFim    = mesFimSelecionado;
    const ano       = anoSelecionado;

    if (mesInicio > mesFim) {
      showMessage("⚠️ O mês de início não pode ser posterior ao mês de fim", "warning");
      return;
    }

    const selecionados = getFuncionariosSelecionados();
    if (!selecionados.length) {
      showMessage("⚠️ Seleciona pelo menos um funcionário", "warning");
      return;
    }

    let html = "";
    for (let mes = mesInicio; mes <= mesFim; mes++) {
      selecionados.forEach(func => {
        html += gerarFolhaHTML(func, mes, ano);
      });
    }

    areaImpressao.innerHTML = html;
    areaImpressao.classList.remove("d-none");

    const totalFolhas = selecionados.length * (mesFim - mesInicio + 1);
    return totalFolhas;
  }

  // =====================================================
  // VALIDAR + CONFIRMAR FERIADOS (antes de gerar as folhas)
  // Devolve true se o utilizador confirmou
  // =====================================================
  async function validarEConfirmarFeriados() {
    if (mesInicioSelecionado > mesFimSelecionado) {
      showMessage("⚠️ O mês de início não pode ser posterior ao mês de fim", "warning");
      return false;
    }
    if (!getFuncionariosSelecionados().length) {
      showMessage("⚠️ Seleciona pelo menos um funcionário", "warning");
      return false;
    }
    return await confirmarFeriados();
  }

  // =====================================================
  // CONVERTER PÁGINAS EM PDF (com progresso)
  // =====================================================
  async function converterParaPDF(paginas, opcoes = {}) {
    const { orientation = "p", canvasWidth = 794 } = opcoes;
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF(orientation, "mm", "a4");

    for (let i = 0; i < paginas.length; i++) {
      showProgressToast(TOAST_PROGRESSO_ID, `⏳ A gerar folha ${i + 1} de ${paginas.length}...`, "info");

      const canvas = await html2canvas(paginas[i], {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        width: canvasWidth
      });
      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgH = (canvas.height * pageW) / canvas.width;
      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, 0, pageW, Math.min(imgH, pageH));
    }

    return pdf;
  }

  function setBotoesGeracao(desativado) {
    btnGerarFolhas.disabled = desativado;
    btnGerarPDF.disabled = desativado;
    btnGerarCalendarioImprimir.disabled = desativado;
    btnGerarCalendarioPDF.disabled = desativado;
  }

  // =====================================================
  // BOTÃO GERAR E IMPRIMIR
  // =====================================================
  btnGerarFolhas.addEventListener("click", async () => {
    setBotoesGeracao(true);
    try {
      const confirmado = await validarEConfirmarFeriados();
      if (!confirmado) return;

      const total = gerarFolhas();
      if (!total) return;

      showProgressToast(TOAST_PROGRESSO_ID, `⏳ A gerar ${total} folha(s), aguarde...`, "info");

      if (!window.jspdf) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }
      if (!window.html2canvas) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }

      const paginas = areaImpressao.querySelectorAll(".folha-hora-page");
      const pdf = await converterParaPDF(paginas);

      showProgressToast(TOAST_PROGRESSO_ID, "⏳ A abrir diálogo de impressão...", "info");

      pdf.autoPrint();
      const blob = pdf.output("blob");
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement("iframe");
      iframe.style.display = "none";
      iframe.src = url;
      document.body.appendChild(iframe);

      await new Promise((resolve) => {
        let limpo = false;
        const limpar = () => {
          if (limpo) return;
          limpo = true;
          clearTimeout(timeoutSeguranca);
          iframe.remove();
          URL.revokeObjectURL(url);
          resolve();
        };

        // Rede de segurança INDEPENDENTE do onload — garante que nunca fica preso
        const timeoutSeguranca = setTimeout(limpar, 15000);

        iframe.onload = () => {
          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            iframe.contentWindow.addEventListener("afterprint", limpar);
          } catch (e) {
            console.error("Erro ao imprimir iframe:", e);
            limpar();
          }
        };
      });

      areaImpressao.innerHTML = "";
      areaImpressao.classList.add("d-none");

      showProgressToast(TOAST_PROGRESSO_ID, "✅ Impressão concluída!", "success");
      fecharProgressToast(TOAST_PROGRESSO_ID);

    } catch (err) {
      console.error("Erro ao imprimir:", err);
      showProgressToast(TOAST_PROGRESSO_ID, "❌ Erro ao imprimir: " + err.message, "danger");
      fecharProgressToast(TOAST_PROGRESSO_ID);
    } finally {
      setBotoesGeracao(false);
    }
  });

  // =====================================================
  // BOTÃO EXPORTAR PDF
  // =====================================================
  btnGerarPDF.addEventListener("click", async () => {
    setBotoesGeracao(true);
    try {
      const confirmado = await validarEConfirmarFeriados();
      if (!confirmado) return;

      const total = gerarFolhas();
      if (!total) return;

      showProgressToast(TOAST_PROGRESSO_ID, `⏳ A gerar ${total} folha(s), aguarde...`, "info");

      if (!window.jspdf) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }
      if (!window.html2canvas) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }

      const paginas = areaImpressao.querySelectorAll(".folha-hora-page");
      const pdf = await converterParaPDF(paginas);

      const nomeMesInicio = MESES_PT[mesInicioSelecionado];
      const nomeMesFim    = MESES_PT[mesFimSelecionado];
      let nomeArquivo = `Folhas_Horas_${nomeMesInicio}`;
      if (mesInicioSelecionado !== mesFimSelecionado) nomeArquivo += `_a_${nomeMesFim}`;
      nomeArquivo += `_${anoSelecionado}.pdf`;

      pdf.save(nomeArquivo);

      areaImpressao.innerHTML = "";
      areaImpressao.classList.add("d-none");

      showProgressToast(TOAST_PROGRESSO_ID, "✅ PDF exportado com sucesso!", "success");
      fecharProgressToast(TOAST_PROGRESSO_ID);

    } catch (err) {
      console.error("Erro ao gerar PDF:", err);
      showProgressToast(TOAST_PROGRESSO_ID, "❌ Erro ao gerar PDF: " + err.message, "danger");
      fecharProgressToast(TOAST_PROGRESSO_ID);
    } finally {
      setBotoesGeracao(false);
    }
  });

  // =====================================================
  // BOTÃO CALENDÁRIO — IMPRIMIR
  // =====================================================
  btnGerarCalendarioImprimir.addEventListener("click", async () => {
    setBotoesGeracao(true);
    try {
      const total = gerarCalendarios();
      if (!total) return;

      showProgressToast(TOAST_PROGRESSO_ID, `⏳ A gerar ${total} calendário(s), aguarde...`, "info");

      if (!window.jspdf) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }
      if (!window.html2canvas) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }

      const paginas = areaImpressao.querySelectorAll(".folha-calendario-page");
      const pdf = await converterParaPDF(paginas, { orientation: "l", canvasWidth: 1123 });

      showProgressToast(TOAST_PROGRESSO_ID, "⏳ A abrir diálogo de impressão...", "info");

      pdf.autoPrint();
      const blob = pdf.output("blob");
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement("iframe");
      iframe.style.display = "none";
      iframe.src = url;
      document.body.appendChild(iframe);

      await new Promise((resolve) => {
        let limpo = false;
        const limpar = () => {
          if (limpo) return;
          limpo = true;
          clearTimeout(timeoutSeguranca);
          iframe.remove();
          URL.revokeObjectURL(url);
          resolve();
        };
        const timeoutSeguranca = setTimeout(limpar, 15000);
        iframe.onload = () => {
          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            iframe.contentWindow.addEventListener("afterprint", limpar);
          } catch (e) {
            console.error("Erro ao imprimir iframe:", e);
            limpar();
          }
        };
      });

      areaImpressao.innerHTML = "";
      areaImpressao.classList.add("d-none");

      showProgressToast(TOAST_PROGRESSO_ID, "✅ Impressão concluída!", "success");
      fecharProgressToast(TOAST_PROGRESSO_ID);

    } catch (err) {
      console.error("Erro ao imprimir:", err);
      showProgressToast(TOAST_PROGRESSO_ID, "❌ Erro ao imprimir: " + err.message, "danger");
      fecharProgressToast(TOAST_PROGRESSO_ID);
    } finally {
      setBotoesGeracao(false);
    }
  });

  // =====================================================
  // BOTÃO CALENDÁRIO — EXPORTAR PDF
  // =====================================================
  btnGerarCalendarioPDF.addEventListener("click", async () => {
    setBotoesGeracao(true);
    try {
      const total = gerarCalendarios();
      if (!total) return;

      showProgressToast(TOAST_PROGRESSO_ID, `⏳ A gerar ${total} calendário(s), aguarde...`, "info");

      if (!window.jspdf) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }
      if (!window.html2canvas) {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
        document.head.appendChild(script);
        await new Promise(resolve => { script.onload = resolve; });
      }

      const paginas = areaImpressao.querySelectorAll(".folha-calendario-page");
      const pdf = await converterParaPDF(paginas, { orientation: "l", canvasWidth: 1123 });

      const nomeMesInicio = MESES_PT[mesInicioSelecionado];
      const nomeMesFim    = MESES_PT[mesFimSelecionado];
      let nomeArquivo = `Calendario_Horas_Extra_${nomeMesInicio}`;
      if (mesInicioSelecionado !== mesFimSelecionado) nomeArquivo += `_a_${nomeMesFim}`;
      nomeArquivo += `_${anoSelecionado}.pdf`;

      pdf.save(nomeArquivo);

      areaImpressao.innerHTML = "";
      areaImpressao.classList.add("d-none");

      showProgressToast(TOAST_PROGRESSO_ID, "✅ PDF exportado com sucesso!", "success");
      fecharProgressToast(TOAST_PROGRESSO_ID);

    } catch (err) {
      console.error("Erro ao gerar PDF:", err);
      showProgressToast(TOAST_PROGRESSO_ID, "❌ Erro ao gerar PDF: " + err.message, "danger");
      fecharProgressToast(TOAST_PROGRESSO_ID);
    } finally {
      setBotoesGeracao(false);
    }
  });

  // =====================================================
  // ESTILOS DE IMPRESSÃO
  // =====================================================
  if (!document.getElementById("fh-print-style")) {
    const style = document.createElement("style");
    style.id = "fh-print-style";
    style.textContent = `
      @media print {
        body * { visibility: hidden !important; }
        #areaImpressao,
        #areaImpressao * { visibility: visible !important; }
        #areaImpressao {
          display: block !important;
          position: absolute !important;
          top: 0 !important;
          left: 0 !important;
          width: 100% !important;
        }
        .folha-hora-page {
          border: none !important;
          margin: 0 !important;
          padding: 12mm 12mm 8mm 12mm !important;
          page-break-after: always;
        }
        .folha-hora-page:last-child { page-break-after: auto; }
        .folha-calendario-page {
          border: none !important;
          margin: 0 !important;
          padding: 10mm 14mm !important;
          page-break-after: always;
        }
        .folha-calendario-page:last-child { page-break-after: auto; }
      }
    `;
    document.head.appendChild(style);
  }

  // =====================================================
  // REALTIME
  // =====================================================
  window.folhaHorasRealtimeCallback = async (payload) => {
    await carregarFuncionarios();
  };

  // =====================================================
  // INICIALIZAR
  // =====================================================
  await carregarFuncionarios();

  if (typeof window.ativarRealtimeFuncionarios === "function") {
    await window.ativarRealtimeFuncionarios();
  }

  console.log("✅ Folha de Horas inicializada");
};