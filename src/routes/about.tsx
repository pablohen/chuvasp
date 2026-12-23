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
    <ContentPage size="sm">
      <Stack gap="xl">
        <Stack gap="xs">
          <Title order={1} size="h2">
            Sobre o ChuvaSP
          </Title>
          <Text>
            O ChuvaSP reúne num mapa a chuva, a tendência do nível dos rios, os
            avisos oficiais e as ruas alagadas na Grande São Paulo.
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
              : chuva e nível dos rios, medidos por estações automáticas nos 39
              municípios da Grande São Paulo.
            </List.Item>
            <List.Item>
              <Out href="https://portal.inmet.gov.br/">INMET</Out>: avisos
              meteorológicos para a Grande São Paulo. Os de calor, frio, geada e
              ar seco ficam de fora.
            </List.Item>
            <List.Item>
              <Out href="https://painelalertas.cemaden.gov.br/">Cemaden</Out>:
              alertas abertos para os municípios da Grande São Paulo.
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
              <Out href="https://geosampa.prefeitura.sp.gov.br/">GeoSampa</Out>,
              da Prefeitura de São Paulo: áreas de inundação estimadas, uma
              camada opcional do mapa. É uma estimativa para uma chuva que
              ocorre, em média, uma vez a cada 100 anos, e só nas bacias já
              estudadas. Não mostra onde está alagado agora, e fora dela também
              pode alagar.
            </List.Item>
            <List.Item>
              <Out href="https://www.openstreetmap.org/copyright">
                OpenStreetMap
              </Out>
              : nomes e traçados das ruas, usados para pôr os alagamentos no
              mapa. © colaboradores do OpenStreetMap, sob a licença{" "}
              <Out href="https://opendatacommons.org/licenses/odbl/1-0/">
                ODbL
              </Out>
              .
            </List.Item>
            <List.Item>
              <Out href="https://openfreemap.org/">OpenFreeMap</Out>: o mapa de
              fundo.
            </List.Item>
          </List>
        </Section>

        <Section title="O que os dados não mostram">
          <List spacing="sm">
            <List.Item>
              As medições são automáticas e não passam por validação.
            </List.Item>
            <List.Item>
              “Sem dados” não é “sem chuva”: a estação não enviou medições.
            </List.Item>
            <List.Item>
              O nível dos rios mostra só se a água está subindo, estável ou
              baixando. O ChuvaSP não avalia o risco de transbordamento.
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
              O CGE nem sempre informa quando um alagamento terminou. Depois de
              24 horas, ele deixa de aparecer como ativo e passa a “Sem horário
              de fim informado”.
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
            navegador. O ChuvaSP não a recebe nem a guarda. As buscas também
            ficam no navegador.
          </Text>
          <Text>
            O mapa de fundo é baixado do OpenFreeMap, que recebe do seu
            navegador os pedidos das partes do mapa que você vê.
          </Text>
        </Section>
      </Stack>
    </ContentPage>
  );
}
