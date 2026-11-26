"""Fluxo completo contra o ambiente de test/start-e2e.sh: envio real e área da equipe."""
import asyncio, json, os, sys
from datetime import datetime, timezone
from playwright.async_api import async_playwright

BASE = 'http://localhost:5190/'
OUT = os.environ.get('SHOTS', 'test/shots')
os.makedirs(OUT, exist_ok=True)

def draft(ref, name, person, q2):
    now = datetime.now(timezone.utc).isoformat()
    a = {f'q{i}': {'text': 'Resposta de teste sobre o dia a dia.'} for i in range(1, 11)}
    a['q1'] = {'text': 'O cliente chega, anotamos a placa no caderno e o carro entra na fila.'}
    a['q2'] = {'text': q2}
    a['q4'] = {'choice': 'sim', 'text': 'Esquecemos um carro e o cliente esperou duas horas.'}
    a['q6'] = {'choice': 'parcial', 'text': 'Somo o dinheiro da gaveta no fim da semana.'}
    a['q9'] = {'items': ['Fila no sábado', 'Fiado sem controle', '']}
    return {'version': 1, 'clientRef': ref, 'startedAt': now, 'updatedAt': now, 'answers': a,
            'identity': {'businessName': name, 'responsibleName': person, 'role': 'Gerente', 'city': 'Sorocaba', 'contact': '', 'dailyVolume': 'De 11 a 25'}}

def ok(cond, label):
    print(('ok   ' if cond else 'FALHOU ') + label)
    if not cond: sys.exit(1)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errors = []
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, reduced_motion='reduce')
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))

        for ref, name, person, q2 in [
            ('aaaaaaaa-1111-4111-8111-000000000001', 'Lava Brilho do Vale', 'Carla', 'A fila vira confusão e a espera aumenta.'),
            ('aaaaaaaa-1111-4111-8111-000000000002', '=Espuma & Cia <b>', 'Rui', 'Não sei quem pagou. O caixa não fecha.'),
        ]:
            await pg.goto(BASE)
            await pg.evaluate('d => localStorage.setItem("bastidores:rascunho:v1", d)', json.dumps(draft(ref, name, person, q2)))
            await pg.goto(BASE + '#/diagnostico/revisao'); await pg.reload()
            await pg.get_by_role('checkbox').check()
            if ref.endswith('1'):
                # queda de rede: não pode confirmar nem perder o rascunho
                await pg.route('**/rest/v1/rpc/**', lambda r: r.abort())
                await pg.get_by_role('button', name='Enviar diagnóstico').click()
                await pg.get_by_text('Sem resposta do servidor').wait_for()
                ok(await pg.evaluate('!!localStorage.getItem("bastidores:rascunho:v1")') and '#/enviado' not in pg.url, 'falha de rede mostra erro e mantém o rascunho')
                await pg.unroute('**/rest/v1/rpc/**')
            await pg.get_by_role('button', name='Enviar diagnóstico').click()
            protocol = await pg.get_by_test_id('protocol').inner_text(timeout=15000)
            ok(protocol.startswith('LJ-'), f'envio gravado, protocolo {protocol}')
            ok(await pg.evaluate('localStorage.getItem("bastidores:rascunho:v1")') is None, 'rascunho removido após confirmação')
            if ref.endswith('1'): await pg.screenshot(path=f'{OUT}/enviado.png')

        await pg.goto(BASE + '#/admin')
        await pg.fill('#email', 'equipe@teste.local'); await pg.fill('#senha', 'errada')
        await pg.get_by_role('button', name='Entrar').click()
        await pg.get_by_text('E-mail ou senha incorretos.').wait_for(); ok(True, 'senha errada é recusada')
        await pg.screenshot(path=f'{OUT}/login.png')
        await pg.fill('#senha', 'senha-de-teste-123'); await pg.get_by_role('button', name='Entrar').click()
        await pg.get_by_text('Lava Brilho do Vale').wait_for()
        ok(await pg.locator('.ledger li').count() == 2, 'equipe vê os 2 diagnósticos')
        await pg.screenshot(path=f'{OUT}/lista.png')

        for name in ['Lava Brilho do Vale', '=Espuma & Cia <b>']:
            await pg.goto(BASE + '#/admin'); await pg.get_by_text(name).click()
            await pg.get_by_role('button', name='Marcar o 1º').click()
            await pg.get_by_label('Dor (escolha ou escreva uma nova)').fill('Fila e espera')
            await pg.get_by_label('Problema importante').check()
            await pg.get_by_role('button', name='Salvar problema').click()
            await pg.get_by_text('Problemas marcados (1)').wait_for()
        ok(True, 'problemas marcados e dor reaproveitada entre lava-jatos')

        # trecho selecionado com o mouse vai para o formulário
        await pg.evaluate('''() => { const t = document.getElementById("resposta-q1").firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 15); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }''')
        await pg.locator('.transcript > li').first.get_by_role('button', name='Marcar problema').click()
        ok(await pg.get_by_role('textbox', name='Trecho').input_value() == 'O cliente chega', 'marca só o trecho selecionado')
        await pg.get_by_role('button', name='Salvar problema').click()
        await pg.get_by_text('Problemas marcados (2)').wait_for()
        await pg.get_by_role('button', name='Marcar como analisado').click()
        await pg.get_by_role('button', name='Desmarcar como analisado').wait_for(); ok(True, 'status analisado gravado')
        await pg.screenshot(path=f'{OUT}/detalhe.png')

        await pg.get_by_role('link', name='Comparar respostas').click()
        await pg.locator('.compare > li').first.wait_for()
        ok(await pg.locator('.compare > li').count() == 2, 'comparação lado a lado')
        await pg.screenshot(path=f'{OUT}/comparar.png')
        await pg.get_by_role('link', name='Dores').click()
        await pg.get_by_text('Mapa de recorrência').wait_for()
        ok('2 de 2' in await pg.locator('.themes').first.inner_text(), 'dor recorrente contada nos 2 lava-jatos')
        await pg.screenshot(path=f'{OUT}/dores.png', full_page=True)
        await pg.get_by_role('link', name='Escopo').click()
        await pg.get_by_label('Prioridade de Fila e espera').select_option('essencial')
        await pg.get_by_role('heading', name='Essencial').wait_for()
        note = pg.get_by_label('Anotação sobre Fila e espera')
        await note.fill('Mostrar a ordem dos carros.'); await note.blur(); await pg.wait_for_timeout(800)
        await pg.screenshot(path=f'{OUT}/escopo.png')
        async with pg.expect_download() as d: await pg.get_by_role('button', name='Baixar documento de escopo').click()
        md = open(await (await d.value).path()).read()
        ok('## Essencial' in md and 'Mostrar a ordem dos carros.' in md, 'documento de escopo exportado')
        async with pg.expect_download() as d: await pg.get_by_role('button', name='Respostas (CSV)').click()
        csv = open(await (await d.value).path(), encoding='utf-8-sig').read()
        ok('"\'=Espuma' in csv, 'CSV neutraliza fórmula')

        await pg.set_viewport_size({'width': 390, 'height': 844})
        for hashname, route in [('m-lista', 'admin'), ('m-dores', 'admin/dores'), ('m-escopo', 'admin/escopo')]:
            await pg.goto(BASE + '#/' + route); await pg.wait_for_timeout(600)
            over = await pg.evaluate('document.documentElement.scrollWidth - innerWidth')
            ok(over <= 0, f'sem rolagem lateral no celular: {route} ({over})')
            await pg.screenshot(path=f'{OUT}/{hashname}.png')
        await pg.get_by_role('link', name='Diagnósticos').click(); await pg.get_by_text('Lava Brilho do Vale').click()
        ok(await pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, 'sem rolagem lateral no detalhe')
        await pg.screenshot(path=f'{OUT}/m-detalhe.png')

        await pg.get_by_role('button', name='Excluir diagnóstico').click()
        await pg.get_by_role('button', name='Confirmar: apagar para sempre?').click()
        await pg.locator('.ledger li').first.wait_for()
        ok(await pg.locator('.ledger li').count() == 1, 'exclusão com confirmação')
        await pg.get_by_role('button', name='Sair').click()
        await pg.get_by_role('button', name='Entrar').wait_for(); ok(True, 'sair volta ao login')
        ok(not errors, f'sem erros de página {errors[:3]}')
        await b.close()

asyncio.run(main())
