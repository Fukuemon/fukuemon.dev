import type { Meta, StoryObj } from "@storybook/react-vite";

import { Table } from "./Table";
import styles from "./Table.stories.module.css";

const HEADERS = [
  ["content-type", "application/json; charset=utf-8"],
  ["cache-control", "no-store"],
  ["set-cookie", "session=dummy-value; Path=/; HttpOnly; Secure; SameSite=Lax"],
];

const meta = {
  title: "コンポーネント/Base/Table",
  component: Table,
  args: {
    caption: "レスポンスのヘッダ",
    children: (
      <>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>名前</Table.HeaderCell>
            <Table.HeaderCell>値</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {HEADERS.map(([name, value]) => (
            <Table.Row key={name}>
              <Table.HeaderCell scope="row">{name}</Table.HeaderCell>
              <Table.Cell>{value}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </>
    ),
  },
} satisfies Meta<typeof Table>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "デフォルト" };
export const Wide: Story = {
  name: "横に送る",
  args: {
    caption: "SQL の結果",
    children: (
      <>
        <Table.Header>
          <Table.Row>
            {["id", "name", "email", "created_at", "updated_at", "role", "status"].map((c) => (
              <Table.HeaderCell key={c}>{c}</Table.HeaderCell>
            ))}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {[1, 2].map((id) => (
            <Table.Row key={id}>
              {[
                String(id),
                `user-${id}`,
                `user-${id}@example.com`,
                "2026-01-01 00:00:00",
                "2026-01-02 00:00:00",
                "member",
                "active",
              ].map((v) => (
                <Table.Cell key={v}>{v}</Table.Cell>
              ))}
            </Table.Row>
          ))}
        </Table.Body>
      </>
    ),
  },
  decorators: [
    (Story) => (
      <div className={styles["narrow"]}>
        <Story />
      </div>
    ),
  ],
};
export const Focus: Story = { name: "フォーカス", parameters: { pseudo: { focusVisible: true } } };
export const Compact: Story = { name: "compact", args: { density: "compact" } };
export const NumericColumn: Story = {
  name: "数の列",
  args: {
    caption: "SQL の結果",
    density: "compact",
    children: (
      <>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell align="end">id</Table.HeaderCell>
            <Table.HeaderCell>name</Table.HeaderCell>
            <Table.HeaderCell align="end">price</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {[
            ["1", "pen", "120"],
            ["2", "notebook", "1980"],
          ].map(([id, name, price]) => (
            <Table.Row key={id}>
              <Table.Cell align="end">{id}</Table.Cell>
              <Table.Cell>{name}</Table.Cell>
              <Table.Cell align="end">{price}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </>
    ),
  },
};
export const Grid: Story = {
  name: "格子",
  args: {
    caption: "SQL の結果",
    density: "compact",
    variant: "grid",
    children: (
      <>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell align="end">#</Table.HeaderCell>
            <Table.HeaderCell align="end">id</Table.HeaderCell>
            <Table.HeaderCell>name</Table.HeaderCell>
            <Table.HeaderCell align="end">price</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {[
            ["1", "10", "pen", "120"],
            ["2", "11", "notebook", "1980"],
          ].map(([row, id, name, price]) => (
            <Table.Row key={row}>
              <Table.HeaderCell align="end" scope="row">
                {row}
              </Table.HeaderCell>
              <Table.Cell align="end">{id}</Table.Cell>
              <Table.Cell>{name}</Table.Cell>
              <Table.Cell align="end">{price}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </>
    ),
  },
};
