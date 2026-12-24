import { Anchor, List, Stack, Text, Title } from "@mantine/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ContentPage } from "~/lib/content-page";
import { pageHead } from "~/lib/page-head";

/** Sources, limits and privacy. */
export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      "Sobre",
      "De onde vêm os dados do ChuvaSP, o que eles não mostram e o que acontece com a sua localização.",
      "/about",
    ),
  component: AboutPage,
});

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noreferrer" inherit>
    {children}
  </Anchor>
);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack component="section" gap="xs">
      <Title order={2} size="h4">
        {title}
      </Title>
      {children}
    </Stack>
  );
}

function AboutPage() {
  return (
    <ContentPage maxWidth={720}>
      <Stack gap="xl">
        <Stack gap="xs">
          <Title order={1} size="h2">
            Sobre o ChuvaSP
          </Title>
          <Text>
            O ChuvaSP reúne num mapa a chuva, a tendência do nível dos rios, os
            avisos oficiais no estado de São Paulo, e as ruas alagadas na
            capital.
          </Text>
          <Text fw={600}>
            O ChuvaSP não é um serviço de emergência. Em caso de risco, ligue
            para a Defesa Civil:{" "}
            <Anchor href="tel:199" inherit>
              199
            </Anchor>
            .
          </Text>
        </Stack>

        <Section title="De onde vêm os dados">
          <List spacing="sm">
            <List.Item>
              <Out href="https://cth.daee.sp.gov.br/sibh/">SIBH / SP Águas</Out>
              : chuva e nível dos rios, medidos por estações automáticas em todo
              o estado. Muitos municípios não têm estação: em 24 de dezembro de
              2026, 338 dos 645 não tinham nenhuma de chuva.
            </List.Item>
            <List.Item>
              <Out href="https://portal.inmet.gov.br/">INMET</Out>: avisos
              meteorológicos para o estado. Os de calor, frio, geada e ar seco
              ficam de fora.
            </List.Item>
            <List.Item>
              <Out href="https://painelalertas.cemaden.gov.br/">Cemaden</Out>:
              alertas abertos para os municípios do estado.
            </List.Item>
            <List.Item>
              <Out href="https://www.cgesp.org/">CGE</Out>: ruas alagadas, só na
              cidade de São Paulo e só o que foi informado ao CGE. O{" "}
              <Anchor renderRoot={(p) => <Link {...p} to="/floods" />} inherit>
                histórico de alagamentos
              </Anchor>{" "}
              começa em 1 de janeiro de 2025.
            </List.Item>
            <List.Item>
              <Out href="https://www.ibge.gov.br/geociencias/organizacao-do-territorio/">
                IBGE
              </Out>
              : os limites dos municípios, simplificados, e as regiões do
              painel. São as regiões intermediárias do IBGE, com a de São Paulo
              dividida em Grande São Paulo e Santos.
            </List.Item>
            <List.Item>
              <Out href="https://geosampa.prefeitura.sp.gov.br/">GeoSampa</Out>,
              da Prefeitura de São Paulo: áreas de inundação estimadas, uma
              camada opcional do mapa. É uma estimativa para uma chuva que
              ocorre, em média, uma vez a cada 100 anos, e só nas bacias já
              estudadas. Não mostra onde está alagado agora, e fora dela também
              pode alagar. Os limites das subprefeituras, também do GeoSampa,
              ajudam a encontrar as ruas alagadas. Os dados do GeoSampa têm a
              licença{" "}
              <Out href="https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br">
                CC BY-SA 4.0
              </Out>
              , segundo a{" "}
              <Out href="https://prefeitura.sp.gov.br/web/licenciamento/w/licen%C3%A7a-para-uso-de-dados-do-geosampa">
                Prefeitura
              </Out>
              . O ChuvaSP simplificou os limites e transformou as áreas em
              imagens.
            </List.Item>
            <List.Item>
              <Out href="https://www.chc.ucsb.edu/data/chirps3">CHIRPS v3</Out>,
              Climate Hazards Center, UC Santa Barbara (
              <Out href="https://creativecommons.org/licenses/by/4.0/">
                CC BY 4.0
              </Out>
              ): a chuva de cada mês, estimada a partir de satélites e
              pluviômetros. O ChuvaSP calculou a média de 1991 a 2020 no estado
              e a ajustou ao que os pluviômetros costumam medir. É o “usual” das
              páginas das cidades.
            </List.Item>
            <List.Item>
              <Out href="https://www.openstreetmap.org/copyright">
                OpenStreetMap
              </Out>
              : os dados do mapa de fundo e os nomes e traçados das ruas, usados
              para pôr os alagamentos no mapa. © colaboradores do OpenStreetMap,
              sob a licença{" "}
              <Out href="https://opendatacommons.org/licenses/odbl/1-0/">
                ODbL
              </Out>
              .
            </List.Item>
            <List.Item>
              <Out href="https://openfreemap.org/">OpenFreeMap</Out>: o mapa de
              fundo, no esquema do{" "}
              <Out href="https://openmaptiles.org/">© OpenMapTiles</Out> e com
              dados do OpenStreetMap.
            </List.Item>
          </List>
        </Section>

        <Section title="O que os dados não mostram">
          <List spacing="sm">
            <List.Item>
              As medições são automáticas e não passam por validação.
            </List.Item>
            <List.Item>
              “Sem dados” não é “sem chuva”: a estação não enviou medições, ou
              enviou um total impossível, que o ChuvaSP descarta (acima de 200
              mm em 1 hora, 400 mm em 6 ou 700 mm em 24).
            </List.Item>
            <List.Item>
              Longe das estações, a chuva pode ser outra: metade dos municípios
              fica a mais de 11 km da mais próxima. O painel diz quando uma
              cidade não tem estação.
            </List.Item>
            <List.Item>
              O usual de cada mês é uma estimativa para áreas de cerca de 5 km
              de lado, não uma medição de cada estação. Onde a chuva muda muito
              em poucos quilômetros, como em quase todo o litoral e na serra,
              ele pode errar bastante: ali, o ChuvaSP mostra os números sem
              compará-los.
            </List.Item>
            <List.Item>
              Fora da capital, o ChuvaSP não tem dados de ruas alagadas. Isso
              não quer dizer que não haja alagamentos.
            </List.Item>
            <List.Item>
              O nível dos rios aparece como tendência: subindo, estável ou
              baixando, e quantos centímetros mudou, quando se conhece a unidade
              da estação. Não mostra a partir de que nível o rio transborda. O
              ChuvaSP não avalia o risco de transbordamento.
            </List.Item>
            <List.Item>
              Uma rua que não aparece como alagada pode estar alagada. O ChuvaSP
              não avalia se uma rua ou um trajeto pode ser usado.
            </List.Item>
            <List.Item>
              O local de um alagamento pode ser aproximado: uma linha marca a
              rua quando o ponto exato não é conhecido, e alguns ficam sem local
              no mapa.
            </List.Item>
            <List.Item>
              O CGE nem sempre informa quando um alagamento terminou. Sem essa
              informação, ele deixa de aparecer como ativo e passa a “Sem
              horário de fim informado”. No mapa, depois de 24 horas, e ele fica
              lá até o fim do dia seguinte; na página do dia, assim que o dia
              termina.
            </List.Item>
          </List>
        </Section>

        <Section title="Qual a idade dos dados">
          <Text>
            Os dados são coletados a cada 15 minutos, então o mapa pode demorar
            a mostrar uma chuva repentina. As fontes também podem atrasar ou
            falhar: o painel diz quando foi a última coleta e avisa quando ela
            tem mais de 45 minutos.
          </Text>
          <Text>
            O histórico de alagamentos é lido alguns dias por vez. Um dia ainda
            não lido aparece assim, nunca como um dia sem alagamentos.
          </Text>
        </Section>

        <Section title="Sua localização">
          <Text>
            Quando você usa “Perto de mim”, sua localização fica no seu
            navegador. O ChuvaSP não a recebe nem a guarda, nem a cidade ou a
            região em que você está. O texto das buscas também fica no
            navegador. Já a região que você escolhe, ou a da cidade que você
            abre na busca, fica no endereço da página.
          </Text>
          <Text>
            Quando você abre a página de uma cidade, o ChuvaSP recebe o nome
            dela, como todo site recebe o endereço das páginas que você abre.
          </Text>
          <Text>
            O mapa de fundo é baixado do OpenFreeMap, que recebe do seu
            navegador os pedidos das partes do mapa que você vê. Depois de
            “Perto de mim”, o mapa se aproxima de onde você está, então os
            pedidos são dessa região. O OpenFreeMap não recebe a sua posição
            exata.
          </Text>
          <Text>
            Com as áreas de inundação estimadas ligadas, seu navegador também
            pede ao ChuvaSP as imagens da região que você vê. De perto, cada uma
            cobre cerca de 24 por 37 km.
          </Text>
        </Section>
      </Stack>
    </ContentPage>
  );
}
